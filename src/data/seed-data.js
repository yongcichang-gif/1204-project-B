const standardHours = { days: [1, 2, 3, 4, 5, 6], open: "10:30", close: "21:00" };
const lunchHours = { days: [1, 2, 3, 4, 5, 6], open: "10:30", close: "20:30" };
const sampleMenu = (id) => [{ id: `demo-${id}`, storagePath: "demo/menu-photo", uploadedBy: "demo-seed", uploadedAt: "2026-12-01T04:00:00.000Z", demoPlaceholder: true }];

export const SEED_RESTAURANTS = [
  {
    id: "grandma-braised-pork", name: "阿嬤滷肉飯", address: "中央大學校園周邊", latitude: 24.9697, longitude: 121.1954,
    scope: "nearby", categories: ["rice", "snacks"], priceMin: 70, priceMax: 90, openingHours: lunchHours,
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("grandma-braised-pork"), createdBy: "demo-seed",
    shortDescription: "家常滷汁與現煮白飯，午餐快速上桌。",
  },
  {
    id: "lin-noodles", name: "小林麵館", address: "中大路巷內", latitude: 24.9675, longitude: 121.1960,
    scope: "nearby", categories: ["noodles"], priceMin: 80, priceMax: 120, openingHours: standardHours,
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("lin-noodles"), createdBy: "demo-seed",
    shortDescription: "湯麵、乾麵與幾款家常小菜。",
  },
  {
    id: "campus-buffet", name: "學餐自助餐", address: "中央大學校園內", latitude: 24.9678, longitude: 121.1938,
    scope: "campus", categories: ["rice", "light"], priceMin: 65, priceMax: 110, openingHours: { days: [1, 2, 3, 4, 5], open: "10:30", close: "19:00" },
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("campus-buffet"), createdBy: "demo-seed",
    shortDescription: "自選配菜，份量與價格彈性。",
  },
  {
    id: "fu-roast", name: "福記燒臘", address: "中大路 300 號周邊", latitude: 24.9702, longitude: 121.1948,
    scope: "nearby", categories: ["rice"], priceMin: 90, priceMax: 120, openingHours: lunchHours,
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("fu-roast"), createdBy: "demo-seed",
    shortDescription: "燒鴨、叉燒與雙拼便當。",
  },
  {
    id: "lane-chicken-rice", name: "巷口雞肉飯", address: "中大路周邊巷口", latitude: 24.9669, longitude: 121.1970,
    scope: "nearby", categories: ["rice"], priceMin: 80, priceMax: 110, openingHours: standardHours,
    locationStatus: "verified", menuStatus: "missing", menuPhotos: [], createdBy: "demo-seed",
    shortDescription: "雞肉飯與清湯，菜單照片待補。",
  },
  {
    id: "green-light-meals", name: "青禾輕食", address: "中大路周邊", latitude: 24.9710, longitude: 121.1978,
    scope: "nearby", categories: ["light", "rice"], priceMin: 100, priceMax: 150, openingHours: { days: [1, 2, 3, 4, 5, 6], open: "09:30", close: "18:30" },
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("green-light-meals"), createdBy: "demo-seed",
    shortDescription: "沙拉、飯盒與清爽飲品。",
  },
  {
    id: "night-market-noodles", name: "老街乾拌麵", address: "中壢區中大路周邊", latitude: 24.9659, longitude: 121.1909,
    scope: "offCampus", categories: ["noodles", "snacks"], priceMin: 75, priceMax: 115, openingHours: { days: [1, 2, 3, 4, 5, 6], open: "11:00", close: "22:00" },
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("night-market-noodles"), createdBy: "demo-seed",
    shortDescription: "乾拌麵搭配滷味小菜。",
  },
  {
    id: "home-style-bento", name: "家常好食便當", address: "中大路 300 號附近", latitude: 24.9648, longitude: 121.1980,
    scope: "offCampus", categories: ["rice"], priceMin: 95, priceMax: 135, openingHours: standardHours,
    locationStatus: "verified", menuStatus: "missing", menuPhotos: [], createdBy: "demo-seed",
    shortDescription: "每日主菜不同，營業時間待店家確認。",
  },
  {
    id: "soup-and-rice", name: "暖心湯飯", address: "中壢區中央大學周邊", latitude: 24.9723, longitude: 121.1918,
    scope: "offCampus", categories: ["rice", "light"], priceMin: 110, priceMax: 160, openingHours: null,
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("soup-and-rice"), createdBy: "demo-seed",
    shortDescription: "湯品與簡單飯食，營業資訊待確認。",
  },
  {
    id: "campus-snack-shop", name: "小巷子小吃", address: "中央大學校園附近", latitude: 24.9660, longitude: 121.1920,
    scope: "campus", categories: ["snacks", "noodles"], priceMin: 55, priceMax: 95, openingHours: { days: [1, 2, 3, 4, 5], open: "11:00", close: "17:30" },
    locationStatus: "verified", menuStatus: "available", menuPhotos: sampleMenu("campus-snack-shop"), createdBy: "demo-seed",
    shortDescription: "簡單小吃與平價麵食。",
  },
  {
    id: "pending-location", name: "新補店家範例", address: "中大路附近（待管理者確認）", latitude: null, longitude: null,
    scope: null, categories: [], priceMin: null, priceMax: null, openingHours: null,
    locationStatus: "pending", menuStatus: "missing", menuPhotos: [], createdBy: "demo-seed",
    shortDescription: "示範位置待確認狀態。",
  },
];

export const CATEGORY_LABELS = Object.freeze({
  rice: "飯類",
  noodles: "麵類",
  snacks: "小吃",
  light: "輕食",
});

export const SCOPE_LABELS = Object.freeze({
  campus: "校內附近",
  nearby: "校內附近",
  offCampus: "離開學校",
});
