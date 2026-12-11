import { SEED_RESTAURANTS } from "../data/seed-data.js";

const RESTAURANTS_KEY = "what-to-eat:restaurants:v1";
const RECORDS_KEY_PREFIX = "what-to-eat:meal-records:v1:";

function clone(value) {
  return structuredClone(value);
}

export class MockRepository {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
  }

  getRestaurants() {
    const raw = this.storage?.getItem(RESTAURANTS_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const restaurants = parsed
            .filter((item) => item?.id !== "pending-location")
            .map((item) => {
              const migrated = { ...item };
              delete migrated.locationStatus;
              if (migrated.shortDescription === "位置待管理者確認，確認後即可參與距離推薦。") {
                migrated.shortDescription = "由使用者新增。";
              }
              return migrated;
            });
          if (JSON.stringify(restaurants) !== JSON.stringify(parsed)) this.#writeRestaurants(restaurants);
          return restaurants;
        }
      } catch { this.storage?.removeItem(RESTAURANTS_KEY); }
    }
    const seeded = clone(SEED_RESTAURANTS);
    this.#writeRestaurants(seeded);
    return seeded;
  }

  #writeRestaurants(restaurants) {
    this.storage?.setItem(RESTAURANTS_KEY, JSON.stringify(restaurants));
  }

  getRecords(uid) {
    if (!uid) return [];
    try { return JSON.parse(this.storage?.getItem(`${RECORDS_KEY_PREFIX}${uid}`) || "[]"); }
    catch { return []; }
  }

  #writeRecords(uid, records) {
    if (!uid) throw new Error("請先登入才能儲存用餐紀錄。");
    this.storage?.setItem(`${RECORDS_KEY_PREFIX}${uid}`, JSON.stringify(records));
  }

  addRestaurant(input, uid, now = new Date()) {
    if (!uid) throw new Error("請先登入才能新增店家。");
    const name = input.name?.trim();
    const address = input.address?.trim();
    if (!name || !address) throw new Error("店名與地址為必填欄位。");
    const restaurants = this.getRestaurants();
    const restaurant = {
      id: globalThis.crypto?.randomUUID?.() || `restaurant-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name,
      address,
      latitude: null,
      longitude: null,
      scope: null,
      categories: [],
      priceMin: null,
      priceMax: null,
      openingHours: null,
      menuStatus: "missing",
      menuPhotos: [],
      createdBy: uid,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      shortDescription: "由使用者新增。",
    };
    restaurants.unshift(restaurant);
    this.#writeRestaurants(restaurants);
    return restaurant;
  }

  addPhotoIndex(restaurantId, photoMetadata, uid, now = new Date()) {
    if (!uid) throw new Error("請先登入才能上傳菜單照片。");
    const restaurants = this.getRestaurants();
    const restaurant = restaurants.find((item) => item.id === restaurantId);
    if (!restaurant) throw new Error("找不到這間店家，請重新整理後再試。");
    const photo = {
      id: photoMetadata.id,
      storagePath: photoMetadata.storagePath,
      contentType: photoMetadata.contentType,
      sizeBytes: photoMetadata.sizeBytes,
      uploadedBy: uid,
      uploadedAt: now.toISOString(),
      name: photoMetadata.name,
    };
    restaurant.menuPhotos = [...(restaurant.menuPhotos || []), photo];
    restaurant.menuStatus = "available";
    restaurant.updatedAt = now.toISOString();
    this.#writeRestaurants(restaurants);
    return photo;
  }

  createMealRecord(uid, restaurant, eatenAt, now = new Date()) {
    if (!uid) throw new Error("請先登入才能記錄用餐。");
    if (!restaurant?.id || !restaurant?.name) throw new Error("請選擇有效的店家。");
    const records = this.getRecords(uid);
    const record = {
      id: globalThis.crypto?.randomUUID?.() || `record-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      restaurantId: restaurant.id,
      restaurantNameSnapshot: restaurant.name,
      eatenAt: new Date(eatenAt).toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    records.push(record);
    this.#writeRecords(uid, records);
    return record;
  }

  updateMealRecord(uid, recordId, changes, now = new Date()) {
    const records = this.getRecords(uid);
    const index = records.findIndex((record) => record.id === recordId);
    if (index === -1) throw new Error("找不到這筆用餐紀錄。");
    const restaurant = this.getRestaurants().find((item) => item.id === changes.restaurantId);
    if (!restaurant) throw new Error("請選擇有效的店家。");
    records[index] = {
      ...records[index],
      restaurantId: restaurant.id,
      restaurantNameSnapshot: restaurant.name,
      eatenAt: new Date(changes.eatenAt).toISOString(),
      updatedAt: now.toISOString(),
    };
    this.#writeRecords(uid, records);
    return records[index];
  }

  deleteMealRecord(uid, recordId) {
    const records = this.getRecords(uid);
    const next = records.filter((record) => record.id !== recordId);
    if (next.length === records.length) throw new Error("找不到這筆用餐紀錄。");
    this.#writeRecords(uid, next);
  }

  getMealRecords(uid) {
    return this.getRecords(uid).sort((a, b) => new Date(b.eatenAt) - new Date(a.eatenAt));
  }
}

export const repositoryKeys = Object.freeze({ RESTAURANTS_KEY, RECORDS_KEY_PREFIX });
