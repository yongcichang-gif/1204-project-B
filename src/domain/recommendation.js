import { isRestaurantOpen } from "./time.js";

export const RECENT_WINDOW_MS = 72 * 60 * 60 * 1000;

export function wasEatenWithin(recordedRestaurantIds, records, now = new Date(), windowMs = RECENT_WINDOW_MS) {
  const idSet = recordedRestaurantIds instanceof Set ? recordedRestaurantIds : new Set(recordedRestaurantIds);
  const lowerBound = now.getTime() - windowMs;
  return records.some((record) => idSet.has(record.restaurantId) && new Date(record.eatenAt).getTime() >= lowerBound && new Date(record.eatenAt).getTime() <= now.getTime());
}

export function applyFilters(restaurants, records, filters = {}, now = new Date()) {
  const recentIds = new Set(records
    .filter((record) => {
      const eatenAt = new Date(record.eatenAt).getTime();
      return eatenAt >= now.getTime() - RECENT_WINDOW_MS && eatenAt <= now.getTime();
    })
    .map((record) => record.restaurantId));
  const keyword = (filters.keyword || "").trim().toLocaleLowerCase("zh-TW");
  const selectedScopes = Array.isArray(filters.scopes) ? filters.scopes : [];
  const selectedCategories = Array.isArray(filters.categories) ? filters.categories : [];
  const minPrice = filters.priceBand?.min ?? null;
  const maxPrice = filters.priceBand?.max ?? null;

  return restaurants.filter((restaurant) => {
    if (restaurant.locationStatus !== "verified") return false;
    if (selectedScopes.length) {
      const isCampusNearby = ["campus", "nearby"].includes(restaurant.scope);
      const matchesScope = (isCampusNearby && selectedScopes.includes("campusNearby")) || (restaurant.scope === "offCampus" && selectedScopes.includes("offCampus"));
      if (!matchesScope) return false;
    }
    if (selectedCategories.length && !selectedCategories.some((category) => restaurant.categories?.includes(category))) return false;
    if (filters.maxWalkMinutes != null && (restaurant.walkMinutes == null || restaurant.walkMinutes > filters.maxWalkMinutes)) return false;
    if (filters.excludeRecent && recentIds.has(restaurant.id)) return false;
    if (minPrice != null || maxPrice != null) {
      if (restaurant.priceMin == null || restaurant.priceMax == null) return false;
      if (maxPrice != null && restaurant.priceMin > maxPrice) return false;
      if (minPrice != null && restaurant.priceMax < minPrice) return false;
    }
    if (keyword) {
      const haystack = [restaurant.name, ...(restaurant.categories || []).map((category) => category.toLocaleLowerCase("zh-TW"))]
        .join(" ").toLocaleLowerCase("zh-TW");
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
}

export function pendingLocationMatches(restaurants, keyword = "") {
  const term = keyword.trim().toLocaleLowerCase("zh-TW");
  return restaurants.filter((restaurant) => {
    if (restaurant.locationStatus === "verified") return false;
    if (!term) return true;
    return `${restaurant.name} ${restaurant.address}`.toLocaleLowerCase("zh-TW").includes(term);
  });
}

export function getRecommendationCandidates(restaurants, records, { now = new Date(), excludeRecent = true } = {}) {
  const recentIds = new Set(records
    .filter((record) => {
      const time = new Date(record.eatenAt).getTime();
      return time >= now.getTime() - RECENT_WINDOW_MS && time <= now.getTime();
    })
    .map((record) => record.restaurantId));

  return restaurants.filter((restaurant) => {
    if (restaurant.locationStatus !== "verified") return false;
    if (!restaurant.name || !restaurant.scope || !restaurant.categories?.length) return false;
    if (restaurant.priceMin == null || restaurant.priceMax == null) return false;
    if (isRestaurantOpen(restaurant, now) === false) return false;
    if (excludeRecent && recentIds.has(restaurant.id)) return false;
    return true;
  });
}

export function recommendBatch(restaurants, records, {
  now = new Date(),
  excludeRecent = true,
  excludeIds = [],
  limit = 3,
  random = Math.random,
} = {}) {
  const excluded = new Set(excludeIds);
  const candidates = getRecommendationCandidates(restaurants, records, { now, excludeRecent })
    .filter((restaurant) => !excluded.has(restaurant.id));
  const pool = [...candidates];
  const picked = [];
  while (pool.length && picked.length < limit) {
    const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    picked.push(pool.splice(index, 1)[0]);
  }
  return { items: picked, totalCandidates: candidates.length };
}

export function buildReason(restaurant, records, now = new Date()) {
  const reasons = [];
  if (restaurant.walkMinutes != null) reasons.push(`距離工程一館約 ${restaurant.walkMinutes} 分鐘`);
  const recentlyEaten = records.some((record) => record.restaurantId === restaurant.id && new Date(record.eatenAt).getTime() >= now.getTime() - RECENT_WINDOW_MS);
  if (!recentlyEaten) reasons.push("最近 3 天尚未記錄吃過");
  if (isRestaurantOpen(restaurant, now) === true) reasons.push("目前營業中");
  else if (isRestaurantOpen(restaurant, now) === null) reasons.push("營業資訊待確認");
  return reasons.slice(0, 2).join("，");
}
