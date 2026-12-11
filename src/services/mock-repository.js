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

  supplementRestaurantInfo(restaurantId, input, uid, now = new Date()) {
    if (!uid) throw new Error("請先登入才能補充店家資訊。");
    const restaurants = this.getRestaurants();
    const restaurant = restaurants.find((item) => item.id === restaurantId);
    if (!restaurant) throw new Error("找不到這間店家，請重新整理後再試。");
    const changes = {};
    const text = (value) => String(value ?? "").trim();
    const latitudeText = text(input.latitude);
    const longitudeText = text(input.longitude);

    if (restaurant.latitude == null || restaurant.longitude == null) {
      if (latitudeText || longitudeText) {
        if (!latitudeText || !longitudeText) throw new Error("請同時填寫緯度與經度。");
        const latitude = Number(latitudeText);
        const longitude = Number(longitudeText);
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
          throw new Error("請輸入有效的緯度與經度。");
        }
        if (restaurant.latitude == null) changes.latitude = latitude;
        if (restaurant.longitude == null) changes.longitude = longitude;
      }
    }

    const allowedScopes = new Set(["campus", "nearby", "offCampus"]);
    const scope = text(input.scope);
    if (!restaurant.scope && allowedScopes.has(scope)) changes.scope = scope;

    const allowedCategories = new Set(["rice", "noodles", "snacks", "light"]);
    if (!(restaurant.categories || []).length && Array.isArray(input.categories)) {
      const categories = [...new Set(input.categories.filter((category) => allowedCategories.has(category)))];
      if (categories.length) changes.categories = categories;
    }

    const minText = text(input.priceMin);
    const maxText = text(input.priceMax);
    if (restaurant.priceMin == null || restaurant.priceMax == null) {
      if (minText || maxText) {
        const priceMin = minText ? Number(minText) : restaurant.priceMin;
        const priceMax = maxText ? Number(maxText) : restaurant.priceMax;
        if (!Number.isFinite(priceMin) || !Number.isFinite(priceMax) || priceMin <= 0 || priceMax < priceMin) {
          throw new Error("請輸入有效的最低與最高價位，最高價不可低於最低價。");
        }
        if (restaurant.priceMin == null) changes.priceMin = priceMin;
        if (restaurant.priceMax == null) changes.priceMax = priceMax;
      }
    }

    const days = [...new Set((Array.isArray(input.days) ? input.days : []).map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))];
    const opens = text(input.open);
    const closes = text(input.close);
    const hasHours = days.length || opens || closes;
    const validTime = (value) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
    if (!restaurant.openingHours && hasHours) {
      if (!days.length || !validTime(opens) || !validTime(closes)) throw new Error("營業時間請選擇至少一天，並填寫完整的開始與結束時間。");
      changes.openingHours = { days, open: opens, close: closes };
    }

    const description = text(input.shortDescription);
    if ((!restaurant.shortDescription || restaurant.shortDescription === "由使用者新增。") && description) {
      changes.shortDescription = description;
    }

    if (!Object.keys(changes).length) throw new Error("請至少補上一項尚未提供的資訊。");
    Object.assign(restaurant, changes, { updatedAt: now.toISOString(), updatedBy: uid });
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
