import test from "node:test";
import assert from "node:assert/strict";
import { addDistanceToRestaurants, estimatedWalkMinutes, haversineMeters } from "../src/domain/geo.js";
import { applyFilters, getRecommendationCandidates, recommendBatch, RECENT_WINDOW_MS } from "../src/domain/recommendation.js";
import { isRestaurantOpen, taipeiDateTimeFromInput, toLocalDateTimeValue } from "../src/domain/time.js";

const base = {
  id: "place-a", name: "中大好食堂", address: "中大路 1 號", latitude: 24.969,
  longitude: 121.195, scope: "nearby", categories: ["rice"], priceMin: 80,
  priceMax: 120, openingHours: null, menuStatus: "missing",
};
const at = (iso) => new Date(iso);

test("距離計算使用 Haversine 並按規格向上估算步行時間", () => {
  const from = { latitude: 24.9683, longitude: 121.1944 };
  assert.equal(haversineMeters(from, from), 0);
  assert.equal(estimatedWalkMinutes(from, from), 0);
  assert.equal(haversineMeters(from, { latitude: 24.9683, longitude: 121.2044 }) > 900, true);
  assert.equal(estimatedWalkMinutes(from, { latitude: 24.9683, longitude: 121.2044 }), 18);
  assert.equal(addDistanceToRestaurants([base], from)[0].walkMinutes, 2);
  assert.equal(haversineMeters(from, { latitude: null, longitude: 1 }), null);
});

test("營業時間支援台北時區、休息日與跨日營業", () => {
  const overnight = { ...base, openingHours: { days: [5], open: "22:00", close: "02:00" } };
  assert.equal(isRestaurantOpen(overnight, at("2026-12-04T15:00:00.000Z")), true); // Fri 23:00 Taipei
  assert.equal(isRestaurantOpen(overnight, at("2026-12-04T18:00:00.000Z")), false); // Sat 02:00 Taipei
  assert.equal(isRestaurantOpen({ ...base, openingHours: { days: [1], open: "09:00", close: "17:00" } }, at("2026-12-04T04:00:00.000Z")), false);
  assert.equal(isRestaurantOpen(base, new Date()), null);
});

test("台北 datetime-local 雙向轉換並拒絕無效日期", () => {
  const iso = taipeiDateTimeFromInput("2026-12-04T12:30");
  assert.equal(iso, "2026-12-04T04:30:00.000Z");
  assert.equal(toLocalDateTimeValue(new Date(iso)), "2026-12-04T12:30");
  assert.equal(taipeiDateTimeFromInput("2026-02-30T12:30"), null);
  assert.equal(taipeiDateTimeFromInput("2026-12-04T25:30"), null);
});

test("推薦排除 72 小時內用餐，保留逾期紀錄並抽出互不重複店家", () => {
  const now = at("2026-12-04T04:00:00.000Z");
  const restaurants = [base, { ...base, id: "place-b", name: "第二家" }, { ...base, id: "place-c", name: "第三家" }];
  const records = [
    { restaurantId: "place-a", eatenAt: new Date(now - RECENT_WINDOW_MS + 1).toISOString() },
    { restaurantId: "place-b", eatenAt: new Date(now - RECENT_WINDOW_MS - 1).toISOString() },
  ];
  const eligible = getRecommendationCandidates(restaurants, records, { now });
  assert.deepEqual(eligible.map((restaurant) => restaurant.id).sort(), ["place-b", "place-c"]);
  const batch = recommendBatch(restaurants, records, { now, random: () => 0, limit: 3 });
  assert.equal(batch.items.length, 2);
  assert.equal(new Set(batch.items.map((item) => item.id)).size, 2);
});

test("推薦排除已打烊店家，但可納入使用者直接新增且資料未補齊的店家", () => {
  const now = at("2026-12-04T04:00:00.000Z");
  const restaurants = [
    { ...base, id: "closed", openingHours: { days: [5], open: "08:00", close: "10:00" } },
    { id: "new", name: "新店", address: "中大路 100 號", latitude: null, longitude: null, scope: null, categories: [], priceMin: null, priceMax: null, openingHours: null },
    { ...base, id: "unknown" },
  ];
  assert.deepEqual(getRecommendationCandidates(restaurants, [], { now }).map((item) => item.id), ["new", "unknown"]);
  assert.equal(applyFilters([restaurants[1]], [], {}).length, 1);
});

test("搜尋、價位重疊及多條件篩選採 AND 邏輯", () => {
  const restaurants = [
    { ...base, id: "near", categories: ["rice", "light"], priceMin: 90, priceMax: 125, walkMinutes: 5 },
    { ...base, id: "far", name: "遠方麵館", categories: ["noodles"], priceMin: 120, priceMax: 160, walkMinutes: 12, scope: "offCampus" },
    { ...base, id: "new", name: "中大好食堂新店", scope: null, categories: [], priceMin: null, priceMax: null, walkMinutes: null },
  ];
  const result = applyFilters(restaurants, [], {
    keyword: "好食", scopes: ["campusNearby"], categories: ["rice"], maxWalkMinutes: 5,
    priceBand: { min: 101, max: 150 }, excludeRecent: false,
  });
  assert.deepEqual(result.map((item) => item.id), ["near"]);
  assert.deepEqual(applyFilters(restaurants, [], { keyword: "麵" }).map((item) => item.id), ["far"]);
});

test("店家搜尋可用地址找到新店", () => {
  const restaurant = { ...base, name: "巷口小店", address: "中央大學中大路 100 號" };
  assert.deepEqual(applyFilters([restaurant], [], { keyword: "中大路 100" }).map((item) => item.id), [restaurant.id]);
});

test("新增飲料、甜點與其他餐點類型可套用篩選", () => {
  const drinksAndDesserts = { ...base, id: "new-category", categories: ["drinks", "desserts", "other"] };
  assert.deepEqual(applyFilters([drinksAndDesserts], [], { categories: ["desserts"] }).map((item) => item.id), ["new-category"]);
});

test("近期排除條件同樣套用在店家搜尋", () => {
  const now = at("2026-12-04T04:00:00.000Z");
  const records = [{ restaurantId: base.id, eatenAt: now.toISOString() }];
  assert.equal(applyFilters([base], records, { excludeRecent: true }, now).length, 0);
  assert.equal(applyFilters([base], records, { excludeRecent: false }, now).length, 1);
});
