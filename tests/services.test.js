import test from "node:test";
import assert from "node:assert/strict";
import { MockAuth } from "../src/services/mock-auth.js";
import { MockRepository, repositoryKeys } from "../src/services/mock-repository.js";
import { MockPhotoStorage, validateMenuPhoto, photoLimits } from "../src/services/mock-photo-storage.js";
import { ThemePreference } from "../src/services/theme-preference.js";
import { hasFirebaseWebConfig } from "../src/firebase-config.js";
import { SEED_RESTAURANTS } from "../src/data/seed-data.js";

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

test("模擬登入狀態可保存與清除", async () => {
  const storage = new MemoryStorage();
  const auth = new MockAuth(storage);
  assert.equal(auth.getCurrentUser(), null);
  const user = await auth.signIn();
  assert.equal(auth.getCurrentUser().uid, user.uid);
  await auth.signOut();
  assert.equal(auth.getCurrentUser(), null);
});

test("主題偏好預設淺色、可保存深色並忽略無效值", () => {
  const storage = new MemoryStorage();
  const theme = new ThemePreference(storage);
  assert.equal(theme.get(), "light");
  assert.equal(theme.set("dark"), true);
  assert.equal(new ThemePreference(storage).get(), "dark");
  assert.equal(theme.set("sepia"), false);
  assert.equal(theme.get(), "dark");
});

test("只有 Firebase Web app 必要設定齊全時才啟用 Google Auth adapter", () => {
  const config = { apiKey: "key", authDomain: "food.example", projectId: "food", appId: "app" };
  assert.equal(hasFirebaseWebConfig(config), true);
  assert.equal(hasFirebaseWebConfig({ ...config, appId: " " }), false);
});

test("店家集合共用，紀錄依 UID 隔離並依時間排序", () => {
  const repository = new MockRepository(new MemoryStorage());
  const restaurant = repository.getRestaurants()[0];
  repository.createMealRecord("user-a", restaurant, "2026-12-03T04:00:00Z");
  repository.createMealRecord("user-a", restaurant, "2026-12-04T04:00:00Z");
  assert.equal(repository.getRestaurants().length, 10);
  assert.equal(repository.getMealRecords("user-a").length, 2);
  assert.equal(repository.getMealRecords("user-a")[0].eatenAt, "2026-12-04T04:00:00.000Z");
  assert.equal(repository.getMealRecords("user-b").length, 0);
});

test("新增店家只需名稱與地址，建立後立即進入可用清單", () => {
  const repository = new MockRepository(new MemoryStorage());
  assert.throws(() => repository.addRestaurant({ name: "好店", address: " " }, "user-a"), /必填/);
  const item = repository.addRestaurant({ name: "測試小店", address: "中央大學附近" }, "user-a");
  assert.equal(item.locationStatus, undefined);
  assert.equal(item.latitude, null);
  assert.equal(item.createdBy, "user-a");
  assert.equal(repository.getRestaurants().some((restaurant) => restaurant.id === item.id), true);
});

test("使用者可補上店家缺少的推薦資訊並保留已存在的內容", () => {
  const repository = new MockRepository(new MemoryStorage());
  const item = repository.addRestaurant({ name: "資料待補店", address: "中大路 2 號" }, "user-a");
  repository.supplementRestaurantInfo(item.id, {
    scope: "nearby", categories: ["rice", "drinks", "desserts", "other"],
    priceMin: "80", priceMax: "120", days: ["1", "2", "3", "4", "5"],
    open: "10:00", close: "20:00", shortDescription: "提供家常飯食。",
  }, "user-b");
  const saved = repository.getRestaurants().find((restaurant) => restaurant.id === item.id);
  assert.equal(saved.latitude, null);
  assert.equal(saved.longitude, null);
  assert.equal(saved.scope, "nearby");
  assert.deepEqual(saved.categories, ["rice", "drinks", "desserts", "other"]);
  assert.equal(saved.priceMin, 80);
  assert.equal(saved.priceMax, 120);
  assert.deepEqual(saved.openingHours, { days: [1, 2, 3, 4, 5], open: "10:00", close: "20:00" });
  assert.equal(saved.shortDescription, "提供家常飯食。");
  assert.equal(saved.updatedBy, "user-b");
  assert.throws(() => repository.supplementRestaurantInfo(item.id, {
    scope: "offCampus", categories: ["noodles"],
    priceMin: "20", priceMax: "30", days: ["0"], open: "08:00", close: "09:00",
    shortDescription: "改寫既有資料",
  }, "user-c"), /至少補上一項/);
  assert.throws(() => repository.supplementRestaurantInfo(item.id, {
    latitude: "24.9", longitude: "121.1",
  }, "user-c"), /至少補上一項/);
  const unchanged = repository.getRestaurants().find((restaurant) => restaurant.id === item.id);
  assert.equal(unchanged.scope, "nearby");
  assert.deepEqual(unchanged.categories, ["rice", "drinks", "desserts", "other"]);
  assert.equal(unchanged.priceMin, 80);
});

test("店家補充資料拒絕不完整價位與營業時間，也不接受座標欄位", () => {
  const repository = new MockRepository(new MemoryStorage());
  const item = repository.addRestaurant({ name: "資料待補店", address: "中大路 2 號" }, "user-a");
  assert.throws(() => repository.supplementRestaurantInfo(item.id, { priceMin: "80" }, "user-a"), /最高價不可低於最低價/);
  assert.throws(() => repository.supplementRestaurantInfo(item.id, { days: ["1"], open: "10:00" }, "user-a"), /營業時間請選擇/);
  const unchanged = repository.getRestaurants().find((restaurant) => restaurant.id === item.id);
  assert.equal(unchanged.latitude, null);
  assert.equal(unchanged.priceMin, null);
  assert.equal(unchanged.openingHours, null);
});

test("existing pending stores migrate to direct-add data and remove the old demo row", () => {
  const storage = new MemoryStorage();
  storage.setItem(repositoryKeys.RESTAURANTS_KEY, JSON.stringify([
    { ...SEED_RESTAURANTS[0], locationStatus: "verified" },
    { id: "legacy-added", name: "使用者新增店家", address: "中大路 1 號", locationStatus: "pending", shortDescription: "位置待管理者確認，確認後即可參與距離推薦。" },
    { id: "pending-location", name: "舊示範店", address: "中大路附近", locationStatus: "pending" },
  ]));
  const restaurants = new MockRepository(storage).getRestaurants();
  assert.deepEqual(restaurants.map((restaurant) => restaurant.id), [SEED_RESTAURANTS[0].id, "legacy-added"]);
  assert.equal(restaurants[1].locationStatus, undefined);
  assert.equal(restaurants[1].shortDescription, "由使用者新增。");
});

test("新增菜單索引保存上傳者與檔案中繼資料並更新店家狀態", () => {
  const repository = new MockRepository(new MemoryStorage());
  const restaurant = repository.addRestaurant({ name: "新店", address: "中大路 1 號" }, "user-a");
  const photo = repository.addPhotoIndex(restaurant.id, {
    id: "photo-123", storagePath: `mock/restaurants/${restaurant.id}/menuPhotos/photo-123`,
    contentType: "image/png", sizeBytes: 2048,
  }, "user-a");
  const updated = repository.getRestaurants().find((item) => item.id === restaurant.id);
  assert.equal(photo.uploadedBy, "user-a");
  assert.equal(photo.sizeBytes, 2048);
  assert.equal(updated.menuStatus, "available");
  assert.equal(updated.menuPhotos[0].storagePath, photo.storagePath);
});

test("用餐紀錄可修改店家與時間並刪除", () => {
  const repository = new MockRepository(new MemoryStorage());
  const [first, second] = repository.getRestaurants();
  const record = repository.createMealRecord("user-a", first, "2026-12-03T04:00:00Z");
  repository.updateMealRecord("user-a", record.id, { restaurantId: second.id, eatenAt: "2026-12-04T04:00:00Z" });
  assert.equal(repository.getMealRecords("user-a")[0].restaurantNameSnapshot, second.name);
  assert.equal(repository.getMealRecords("user-a")[0].eatenAt, "2026-12-04T04:00:00.000Z");
  repository.deleteMealRecord("user-a", record.id);
  assert.equal(repository.getMealRecords("user-a").length, 0);
});

test("菜單照片只接受非空 JPG、PNG、WebP 且不超過 5 MB", () => {
  assert.equal(validateMenuPhoto({ type: "image/jpeg", size: photoLimits.maxBytes }).valid, true);
  assert.match(validateMenuPhoto({ type: "image/svg+xml", size: 12 }).message, /JPG、PNG 或 WebP/);
  assert.match(validateMenuPhoto({ type: "image/png", size: photoLimits.maxBytes + 1 }).message, /5 MB/);
  assert.match(validateMenuPhoto({ type: "image/png", size: 0 }).message, /沒有內容/);
});

test("模擬照片可保存、讀取並清除暫存物件", async () => {
  const revoked = [];
  let nextUrl = 0;
  const storage = new MockPhotoStorage({
    indexedDBImpl: null,
    objectUrl: { createObjectURL: () => `blob:test-${++nextUrl}`, revokeObjectURL: (url) => revoked.push(url) },
  });
  const file = new Blob(["demo image"], { type: "image/png" });
  Object.defineProperty(file, "name", { value: "menu.png" });
  const metadata = await storage.save("place-a", file);
  assert.equal(metadata.storagePath, `mock/restaurants/place-a/menuPhotos/${metadata.id}`);
  assert.equal(await storage.getObjectUrl(metadata.id), "blob:test-1");
  await storage.delete(metadata.id);
  assert.deepEqual(revoked, ["blob:test-1"]);
  assert.equal(await storage.getObjectUrl(metadata.id), null);
});
