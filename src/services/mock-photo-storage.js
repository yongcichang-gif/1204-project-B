const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function validateMenuPhoto(file) {
  if (!file) return { valid: false, message: "請先選擇照片。" };
  if (!ALLOWED_TYPES.has(file.type)) return { valid: false, message: "照片格式請使用 JPG、PNG 或 WebP。" };
  if (file.size > MAX_FILE_BYTES) return { valid: false, message: "照片大小需在 5 MB 以內。" };
  if (file.size === 0) return { valid: false, message: "這個檔案沒有內容，請重新選擇。" };
  return { valid: true, message: "" };
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("圖片儲存失敗。"));
  });
}

export class MockPhotoStorage {
  constructor({ indexedDBImpl = globalThis.indexedDB, objectUrl = globalThis.URL } = {}) {
    this.indexedDB = indexedDBImpl;
    this.objectUrl = objectUrl;
    this.dbPromise = null;
    this.urls = new Map();
    this.memory = new Map();
  }

  async #database() {
    if (!this.indexedDB) return null;
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const request = this.indexedDB.open("what-to-eat-demo-photos", 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("無法開啟圖片儲存區。"));
      });
    }
    return this.dbPromise;
  }

  async save(restaurantId, file) {
    const result = validateMenuPhoto(file);
    if (!result.valid) throw new Error(result.message);
    const id = globalThis.crypto?.randomUUID?.() || `photo-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const photo = {
      id,
      blob: file,
      restaurantId,
      contentType: file.type,
      sizeBytes: file.size,
      name: file.name,
      storagePath: `mock/restaurants/${restaurantId}/menuPhotos/${id}`,
    };
    const db = await this.#database();
    if (db) {
      const tx = db.transaction("photos", "readwrite");
      tx.objectStore("photos").put(photo);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("圖片儲存失敗，請重試。"));
        tx.onabort = () => reject(tx.error || new Error("圖片儲存已取消。"));
      });
    } else {
      // Test and restricted-browser fallback; memory persists for this tab only.
      this.memory.set(id, photo);
    }
    return { ...photo, blob: undefined };
  }

  async getObjectUrl(photoId) {
    if (this.urls.has(photoId)) return this.urls.get(photoId);
    const db = await this.#database();
    const photo = db
      ? await requestToPromise(db.transaction("photos", "readonly").objectStore("photos").get(photoId))
      : this.memory.get(photoId);
    if (!photo?.blob || !this.objectUrl?.createObjectURL) return null;
    const url = this.objectUrl.createObjectURL(photo.blob);
    this.urls.set(photoId, url);
    return url;
  }

  async delete(photoId) {
    const url = this.urls.get(photoId);
    if (url && this.objectUrl?.revokeObjectURL) this.objectUrl.revokeObjectURL(url);
    this.urls.delete(photoId);
    const db = await this.#database();
    if (!db) { this.memory.delete(photoId); return; }
    const tx = db.transaction("photos", "readwrite");
    tx.objectStore("photos").delete(photoId);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("暫存照片清理失敗。"));
      tx.onabort = () => reject(tx.error || new Error("暫存照片清理已取消。"));
    });
  }
}

export const photoLimits = Object.freeze({ maxBytes: MAX_FILE_BYTES, acceptedTypes: [...ALLOWED_TYPES] });
