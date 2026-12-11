import { CATEGORY_LABELS, SCOPE_LABELS } from "./data/seed-data.js";
import { addDistanceToRestaurants } from "./domain/geo.js";
import { applyFilters, buildReason, recommendBatch, RECENT_WINDOW_MS } from "./domain/recommendation.js";
import { formatTaipeiDate, formatTaipeiTime, isRestaurantOpen, taipeiDateTimeFromInput, toLocalDateTimeValue } from "./domain/time.js";
import { MockAuth } from "./services/mock-auth.js";
import { MockRepository } from "./services/mock-repository.js";
import { MockPhotoStorage, validateMenuPhoto } from "./services/mock-photo-storage.js";
import { MockConfigRepository } from "./services/mock-config.js";
import { ThemePreference } from "./services/theme-preference.js";
import { firebaseConfig, hasFirebaseWebConfig } from "./firebase-config.js?v=restaurant-info-2026-12-11";

let auth = new MockAuth();
let authMode = "demo";
let authInitError = "";
if (hasFirebaseWebConfig(firebaseConfig)) {
  try {
    const { createFirebaseAuth } = await import("./services/firebase-auth.js?v=restaurant-info-2026-12-11");
    auth = await createFirebaseAuth(firebaseConfig);
    authMode = "firebase";
  } catch (error) {
    authMode = "firebase-error";
    authInitError = error.message || "Firebase Authentication 初始化失敗，請檢查設定與網路後重新載入。";
  }
}
const repository = new MockRepository();
const photoStorage = new MockPhotoStorage();
const configRepository = new MockConfigRepository();
const themePreference = new ThemePreference();
const app = document.querySelector("#app");
const toast = document.querySelector("#toast");
const state = {
  user: authMode === "firebase-error" ? null : auth.getCurrentUser(), restaurants: [], records: [], page: "home", batch: [], seenIds: new Set(),
  filters: { keyword: "", scopes: [], categories: [], maxWalkMinutes: null, priceBand: null, excludeRecent: false },
  detailId: null, busy: false, loginError: "", loadError: "", exhausted: false, recentExclusionBlocked: false,
  theme: themePreference.get(),
  assistant: { open: false, busy: false, error: "", messages: [], service: null },
};

const icon = (name) => {
  const paths = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="m18 6-12 12M6 6l12 12"/>',
    arrow: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3"/>',
    pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    logout: '<path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
    plate: '<path d="M3 12h18M5 12a7 7 0 0 1 14 0M7 16h10M8 20h8"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5"/><path d="M4 16v4h16v-4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
    moon: '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
    sparkle: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ""}</svg>`;
};

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function initials(name = "同學") { return name.trim().slice(0, 1) || "同"; }
function themeToggle(className = "theme-toggle") {
  const nextTheme = state.theme === "dark" ? "light" : "dark";
  const label = nextTheme === "dark" ? "切換深色主題" : "切換淺色主題";
  return `<button class="${className}" type="button" data-action="toggle-theme" aria-label="${label}" aria-pressed="${state.theme === "dark"}" title="${label}">${icon(state.theme === "dark" ? "sun" : "moon")}<span class="sr-only">${label}</span></button>`;
}
function money(restaurant) {
  if (restaurant.priceMin == null || restaurant.priceMax == null) return "價位待補";
  return restaurant.priceMin === restaurant.priceMax ? `NT$ ${restaurant.priceMin}` : `NT$ ${restaurant.priceMin}–${restaurant.priceMax}`;
}
function openLabel(restaurant) {
  const status = isRestaurantOpen(restaurant);
  return status === true ? "營業中" : status === false ? "目前休息" : "營業資訊未提供";
}
function categoryText(restaurant) { return (restaurant.categories || []).map((value) => CATEGORY_LABELS[value] || value).join("・") || "類型待補"; }
function hasMissingRestaurantInfo(restaurant) {
  return restaurant.latitude == null || restaurant.longitude == null
    || !restaurant.scope || !(restaurant.categories || []).length
    || restaurant.priceMin == null || restaurant.priceMax == null
    || !restaurant.openingHours
    || !restaurant.shortDescription || restaurant.shortDescription === "由使用者新增。";
}
function distanceText(restaurant) {
  if (restaurant.distanceMeters == null) return "步行距離未提供";
  const distance = restaurant.distanceMeters < 1000 ? `${Math.round(restaurant.distanceMeters)} 公尺` : `${(restaurant.distanceMeters / 1000).toFixed(1)} 公里`;
  return `約 ${distance}・步行 ${restaurant.walkMinutes} 分鐘`;
}
function loadData() {
  if (!state.user) { state.restaurants = []; state.records = []; return; }
  state.restaurants = addDistanceToRestaurants(repository.getRestaurants(), configRepository.getCampus());
  state.records = repository.getMealRecords(state.user.uid);
}
function showToast(message, kind = "success") {
  toast.textContent = message;
  toast.className = `toast is-visible ${kind === "error" ? "toast-error" : ""}`;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { toast.className = "toast"; }, 3200);
}
function pageHeading(eyebrow, title, description = "") {
  return `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${description ? `<p class="page-description">${description}</p>` : ""}</div></div>`;
}
function navItem(page, label, glyph) {
  return `<button class="nav-link ${state.page === page ? "is-active" : ""}" data-action="navigate" data-page="${page}" ${state.page === page ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></button>`;
}
function statusPills(restaurant) {
  const values = [];
  if (restaurant.menuStatus !== "available") values.push(["status-soft", "待補菜單"]);
  if (isRestaurantOpen(restaurant) === null) values.push(["status-muted", "營業資訊未提供"]);
  else if (isRestaurantOpen(restaurant) === false) values.push(["status-muted", "目前休息"]);
  return values.map(([className, label]) => `<span class="status-pill ${className}">${label}</span>`).join("");
}
function restaurantCard(restaurant, { featured = false, reason = "" } = {}) {
  const details = [restaurant.walkMinutes != null ? `${restaurant.walkMinutes} 分鐘` : "距離未提供", money(restaurant), categoryText(restaurant)].join("　·　");
  return `<article class="restaurant-card ${featured ? "restaurant-card-featured" : ""}">
    <div class="card-cover ${featured ? "cover-featured" : ""}"><div class="cover-decoration cover-decoration-one"></div><div class="cover-decoration cover-decoration-two"></div><span class="cover-stamp">${icon("plate")}</span><span class="cover-caption">${featured ? "今日推薦" : "中大周邊好食"}</span></div>
    <div class="restaurant-card-body">
      <div class="restaurant-card-top"><div><h${featured ? "2" : "3"}>${escapeHtml(restaurant.name)}</h${featured ? "2" : "3"}><p class="restaurant-address">${icon("pin")}${escapeHtml(restaurant.address)}</p></div><span class="open-badge ${isRestaurantOpen(restaurant) === true ? "is-open" : ""}"><i></i>${openLabel(restaurant)}</span></div>
      ${statusPills(restaurant) ? `<div class="status-row">${statusPills(restaurant)}</div>` : ""}
      <div class="restaurant-meta">${icon("clock")}<span>${escapeHtml(details)}</span></div>
      ${reason ? `<div class="recommend-reason"><span>推薦原因</span>${escapeHtml(reason)}</div>` : ""}
      <div class="card-actions"><button class="button button-dark" data-action="detail" data-id="${escapeHtml(restaurant.id)}">查看店家 ${icon("arrow")}</button><button class="button button-quiet" data-action="select" data-id="${escapeHtml(restaurant.id)}">選這間</button></div>
    </div>
  </article>`;
}
function loginView() {
  const loginLabel = authMode === "firebase" ? "使用 Google 帳號登入" : authMode === "firebase-error" ? "Google 登入暫時無法使用" : "Google 登入（需完成 Firebase 設定）";
  const loginNote = authMode === "firebase" ? "使用 Google 帳號安全登入。店家與紀錄目前仍使用本機示範資料。" : authMode === "firebase-error" ? "Firebase Authentication 初始化失敗，請重新載入或檢查 Firebase 設定。" : "尚未設定 Firebase Web app；目前使用示範登入。設定 src/firebase-config.js 後即可啟用 Google 登入。";
  const loginError = state.loginError || authInitError;
  const demoButton = authMode === "demo" ? `<button class="button button-outline demo-login-button" data-action="login" ${state.busy ? "disabled" : ""}>繼續使用示範帳號</button>` : "";
  return `<main class="login-screen"><section class="login-art"><div class="brand brand-on-art"><span class="brand-mark">食</span><span>吃什麼</span></div><div class="login-art-content"><span class="art-kicker">LUNCH, DECIDED.</span><h1>少一點猶豫，<br>多一點好好吃飯。</h1><p>從中央大學工程一館出發，為今天挑一間剛剛好的店。</p><div class="food-orbit orbit-a">食</div><div class="food-orbit orbit-b">飯</div><div class="food-orbit orbit-c">麵</div><div class="art-plate"><span></span></div><div class="art-squiggle"></div></div><div class="login-art-footer">給每一個不知道午餐吃什麼的日子</div></section><section class="login-panel">${themeToggle("theme-toggle login-theme-toggle")}<div class="login-mobile-brand brand"><span class="brand-mark">食</span><span>吃什麼</span></div><div class="login-card"><span class="login-icon">${icon("plate")}</span><p class="eyebrow">WELCOME TO NCU</p><h2>今天想吃什麼？</h2><p class="login-copy">登入後，看看今天有哪些好選擇，<br>也把喜歡的餐廳記下來。</p><button class="button button-google" data-action="login" ${state.busy || authMode !== "firebase" ? "disabled" : ""}><span class="google-g">G</span>${state.busy ? "登入中…" : loginLabel}</button>${demoButton}${loginError ? `<p class="inline-error" role="alert">${escapeHtml(loginError)}</p>` : ""}<p class="login-note">${escapeHtml(loginNote)}</p></div><div class="login-footnote">中央大學校園周邊・用餐選擇小幫手</div></section></main>`;
}
function homeView() {
  const today = formatTaipeiDate();
  const recordsCount = state.records.filter((record) => Date.now() - new Date(record.eatenAt).getTime() <= RECENT_WINDOW_MS).length;
  const cards = state.batch.map((restaurant, index) => restaurantCard(restaurant, { featured: index === 0, reason: buildReason(restaurant, state.records) })).join("");
  const empty = `<section class="empty-state"><span class="empty-icon">${icon(state.loadError ? "refresh" : "plate")}</span><h2>${state.loadError ? "店家資料暫時無法載入" : state.exhausted ? "已顯示所有合格店家" : "現在還沒有合適的推薦"}</h2><p>${escapeHtml(state.loadError || (state.exhausted ? "這一輪的推薦選項都已看過。重新開始後可再次抽選。" : state.recentExclusionBlocked ? "最近 3 天的用餐紀錄已排除所有合格店家。" : "目前店家資料不足，或店家都已打烊。"))}</p><div class="empty-actions">${state.loadError ? '<button class="button button-dark" data-action="retry-load">重新載入</button>' : state.exhausted ? '<button class="button button-dark" data-action="restart-recommendations">重新開始推薦</button>' : state.recentExclusionBlocked ? '<button class="button button-dark" data-action="relax-recent">放寬近期排除</button>' : ""}<button class="button button-outline" data-action="navigate" data-page="explore">去看看全部店家</button></div></section>`;
  return `<main class="page-content home-page"><div class="welcome-row"><div><p class="eyebrow">${escapeHtml(today)} <span class="eyebrow-dot"></span> 工程一館出發</p><h1>午餐時間，<span>${escapeHtml(state.user.displayName.split(" ")[0])}</span></h1><p class="page-description">今天就交給好選擇來決定。</p></div><div class="today-note"><span class="today-note-icon">✳</span><span>少想一點<br><b>好好吃飯</b></span></div></div>
  <div class="home-toolbar"><div><h2>為你挑選</h2><p>依據營業狀態、距離與近期紀錄</p></div><button class="button button-outline refresh-button" data-action="refresh">${icon("refresh")}換一批</button></div>
  ${state.batch.length ? `<div class="restaurant-grid">${cards}</div>${state.batch.length < 3 ? `<p class="batch-note">目前顯示 ${state.batch.length} 間合適店家。${state.batch.length < 2 ? "" : "已呈現這批全部選項。"}</p>` : ""}` : empty}
  <div class="home-bottom"><div class="distance-note">${icon("pin")} <span>距離以<strong>中央大學工程一館入口</strong>估算，並非即時導航路線。</span></div><button class="text-link" data-action="navigate" data-page="history">最近用餐紀錄 <span>${recordsCount ? `${recordsCount} 筆近期` : "查看紀錄"}</span>${icon("arrow")}</button></div></main>`;
}
function exploreView() {
  const prices = [{ key: "under100", label: "NT$ 100 以下", min: null, max: 100 }, { key: "100to150", label: "NT$ 101–150", min: 101, max: 150 }, { key: "over150", label: "NT$ 151 以上", min: 151, max: null }];
  const chosenPrice = state.filters.priceBand?.key || "";
  return `<main class="page-content explore-page">${pageHeading("FIND YOUR NEXT MEAL", "找一間剛好的", "用店名或條件，找到今天想吃的那一間。")}
  <form id="filter-form" class="filter-panel"><label class="search-box">${icon("search")}<input name="keyword" type="search" placeholder="搜尋店名、地址或餐點類型" value="${escapeHtml(state.filters.keyword)}" autocomplete="off"><button type="button" class="search-clear ${state.filters.keyword ? "is-visible" : ""}" data-action="clear-keyword" aria-label="清除搜尋">${icon("close")}</button></label>
  <div class="filter-group"><span class="filter-label">想去哪裡</span><div class="chip-row"><label class="filter-chip"><input type="checkbox" name="scope" value="campusNearby" ${state.filters.scopes.includes("campusNearby") ? "checked" : ""}><span>校內附近</span></label><label class="filter-chip"><input type="checkbox" name="scope" value="offCampus" ${state.filters.scopes.includes("offCampus") ? "checked" : ""}><span>離開學校</span></label></div></div>
  <div class="filter-group"><span class="filter-label">步行時間上限</span><div class="chip-row">${[5, 10, 15].map((value) => `<label class="filter-chip"><input type="radio" name="walk" value="${value}" ${state.filters.maxWalkMinutes === value ? "checked" : ""}><span>${value} 分鐘</span></label>`).join("")}<label class="filter-chip"><input type="radio" name="walk" value="" ${state.filters.maxWalkMinutes == null ? "checked" : ""}><span>不限</span></label></div></div>
  <div class="filter-group"><span class="filter-label">餐點類型</span><div class="chip-row">${Object.entries(CATEGORY_LABELS).map(([value, label]) => `<label class="filter-chip"><input type="checkbox" name="category" value="${value}" ${state.filters.categories.includes(value) ? "checked" : ""}><span>${label}</span></label>`).join("")}</div></div>
  <div class="filter-group"><span class="filter-label">每人價位</span><div class="chip-row">${prices.map((price) => `<label class="filter-chip"><input type="radio" name="price" value="${price.key}" ${chosenPrice === price.key ? "checked" : ""}><span>${price.label}</span></label>`).join("")}<label class="filter-chip"><input type="radio" name="price" value="" ${!chosenPrice ? "checked" : ""}><span>不限</span></label></div></div>
  <div class="filter-footer"><label class="toggle-row"><input type="checkbox" name="excludeRecent" ${state.filters.excludeRecent ? "checked" : ""}><span class="toggle"></span><span>排除最近 3 天吃過</span></label><button class="button button-quiet clear-filters" type="button" data-action="clear-filters">清除條件</button></div></form>
  <div class="results-heading"><h2>符合條件 <span id="result-count"></span></h2><span>多個條件同時套用</span></div><div id="search-results"></div></main>`;
}
function renderExploreResults() {
  const results = document.querySelector("#search-results");
  if (!results) return;
  const matches = applyFilters(state.restaurants, state.records, state.filters);
  document.querySelector("#result-count").textContent = `（${matches.length}）`;
  results.innerHTML = matches.length
    ? `<div class="result-grid">${matches.map((restaurant) => restaurantCard(restaurant)).join("")}</div>`
    : `<section class="empty-state compact-empty"><span class="empty-icon">${icon("search")}</span><h2>沒有找到符合的店家</h2><p>試著調整搜尋文字或清除部分條件。</p><button class="button button-dark" data-action="clear-filters">清除條件</button></section>`;
}
function recordCard(record) {
  const date = new Date(record.eatenAt);
  const weekday = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "long", day: "numeric", weekday: "short" }).format(date);
  return `<article class="record-card"><div class="record-date"><b>${escapeHtml(weekday)}</b><span>${formatTaipeiTime(date)}</span></div><div class="record-main"><span class="record-icon">${icon("plate")}</span><div><h3>${escapeHtml(record.restaurantNameSnapshot)}</h3><p>已記錄用餐</p></div></div><div class="record-actions"><button class="icon-button" aria-label="修改紀錄" data-action="edit-record" data-id="${escapeHtml(record.id)}">編輯</button><button class="icon-button danger-link" aria-label="刪除紀錄" data-action="delete-record" data-id="${escapeHtml(record.id)}">刪除</button></div></article>`;
}
function historyView() {
  return `<main class="page-content history-page">${pageHeading("YOUR MEAL JOURNAL", "吃過的好味道", "用餐後再記下來，近期推薦會幫你換換口味。")}<div class="history-summary"><span class="summary-mark">${icon("history")}</span><div><b>${state.records.length}</b><span>筆用餐紀錄</span></div><button class="button button-dark" data-action="new-record">${icon("plus")}補登紀錄</button></div>
  <div class="records-heading"><h2>用餐紀錄</h2><span>依時間由新到舊</span></div>${state.records.length ? `<div class="record-list">${state.records.map(recordCard).join("")}</div>` : `<section class="empty-state history-empty"><span class="empty-icon">${icon("history")}</span><h2>還沒有用餐紀錄</h2><p>吃完一餐後，回到店家資訊按「我已吃」即可記錄。</p><button class="button button-dark" data-action="navigate" data-page="explore">先找一間店</button></section>`}</main>`;
}
function addView() {
  return `<main class="page-content add-page">${pageHeading("ADD A PLACE", "分享一家好店", "你知道的好店，讓附近的同學也找得到。")}
  <form id="add-restaurant-form" class="form-card"><div class="form-section-heading"><span class="step-number">01</span><div><h2>店家資料</h2><p>填寫店名與地址，送出後立即加入店家清單。</p></div></div><label class="field-label" for="restaurant-name">店家名稱 <span>必填</span></label><input class="text-input" id="restaurant-name" name="name" required maxlength="80" placeholder="例如：巷口的好味道"><label class="field-label" for="restaurant-address">地址或位置描述 <span>必填</span></label><input class="text-input" id="restaurant-address" name="address" required maxlength="180" placeholder="例如：中大路 300 號附近">
  <div class="form-section-heading photo-heading"><span class="step-number">02</span><div><h2>菜單照片 <small>選填</small></h2><p>可先略過，之後再到店家資訊補上。</p></div></div><label class="upload-zone" for="new-menu-photo"><span class="upload-icon">${icon("upload")}</span><b id="new-photo-label">選擇菜單照片</b><span>JPG、PNG 或 WebP，單張 5 MB 以內</span><input id="new-menu-photo" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="button button-dark submit-add" type="submit">送出店家資料 ${icon("arrow")}</button><p class="form-footnote">新增後可立即搜尋、推薦與記錄；沒有座標的店家不會顯示步行距離。資料目前儲存在此瀏覽器。</p></form></main>`;
}
function detailView() {
  if (!state.detailId) return "";
  const restaurant = state.restaurants.find((item) => item.id === state.detailId);
  if (!restaurant) return "";
  const photos = restaurant.menuPhotos || [];
  const photoList = photos.length ? `<div class="menu-photo-grid">${photos.map((photo, index) => `<div class="menu-photo-tile ${photo.demoPlaceholder ? "menu-photo-demo" : ""}" ${photo.id ? `data-photo-id="${escapeHtml(photo.id)}"` : ""}>${photo.demoPlaceholder ? `<span class="photo-fallback">${icon("plate")}<small>示範菜單圖片 ${index + 1}</small></span>` : `<span class="photo-fallback">${icon("plate")}<small>菜單 ${index + 1}</small></span>`}</div>`).join("")}</div>` : `<div class="menu-empty">${icon("plate")}<span><b>菜單照片待補</b><small>登入者都可以協助補上菜單照片。</small></span></div>`;
  const hours = restaurant.openingHours ? `每週 ${restaurant.openingHours.days.map((day) => ["日", "一", "二", "三", "四", "五", "六"][day]).join("、")}　${restaurant.openingHours.open}–${restaurant.openingHours.close}` : "營業時間未提供";
  const description = restaurant.shortDescription === "由使用者新增。" ? "店家詳細介紹尚未提供。" : restaurant.shortDescription || "由中央大學附近的同學分享。";
  return `<div class="modal-backdrop" data-action="close-detail"><section class="detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title" data-modal-content><button class="modal-close" data-action="close-detail" aria-label="關閉">${icon("close")}</button><div class="detail-hero"><div class="detail-hero-shape"></div><span class="detail-emblem">${icon("plate")}</span><span class="detail-tag">${escapeHtml(SCOPE_LABELS[restaurant.scope] || "地點未分類")}</span></div><div class="detail-content"><p class="eyebrow">RESTAURANT DETAILS</p><h2 id="detail-title">${escapeHtml(restaurant.name)}</h2><p class="detail-address">${icon("pin")}${escapeHtml(restaurant.address)}</p><div class="detail-pills">${statusPills(restaurant)}<span class="open-badge ${isRestaurantOpen(restaurant) === true ? "is-open" : ""}"><i></i>${openLabel(restaurant)}</span></div><div class="detail-facts"><div><span>餐點類型</span><b>${escapeHtml(categoryText(restaurant))}</b></div><div><span>每人價位</span><b>${escapeHtml(money(restaurant))}</b></div><div><span>距離工程一館</span><b>${escapeHtml(distanceText(restaurant))}</b><small>估算距離，非即時導航</small></div><div><span>營業時間</span><b>${escapeHtml(hours)}</b></div></div><p class="detail-description">${escapeHtml(description)}</p><div class="menu-heading"><h3>菜單照片</h3><label class="button button-quiet upload-inline">${icon("plus")}補上照片<input type="file" data-role="detail-photo" accept="image/jpeg,image/png,image/webp"></label></div>${photoList}<div class="detail-actions"><button class="button button-outline" data-action="select" data-id="${escapeHtml(restaurant.id)}">選這間</button><button class="button button-dark" data-action="record-eaten" data-id="${escapeHtml(restaurant.id)}">我已吃 ${icon("arrow")}</button>${hasMissingRestaurantInfo(restaurant) ? `<button class="button button-outline supplement-trigger" data-action="supplement-info" data-id="${escapeHtml(restaurant.id)}">補充店家資訊</button>` : ""}</div><p class="detail-note">「選這間」不會新增用餐紀錄；吃完後再按「我已吃」。${hasMissingRestaurantInfo(restaurant) ? "空白資訊可由使用者補上。" : ""}</p></div></section></div>`;
}
function restaurantInfoModal(restaurantId) {
  const restaurant = state.restaurants.find((item) => item.id === restaurantId);
  if (!restaurant) return "";
  const scopeOptions = [["campus", "校園內"], ["nearby", "中大周邊"], ["offCampus", "離開學校"]];
  const categoryOptions = Object.entries(CATEGORY_LABELS);
  const days = ["日", "一", "二", "三", "四", "五", "六"];
  const missingCoordinates = restaurant.latitude == null || restaurant.longitude == null;
  const missingPrice = restaurant.priceMin == null || restaurant.priceMax == null;
  const missingDescription = !restaurant.shortDescription || restaurant.shortDescription === "由使用者新增。";
  return `<div class="modal-backdrop" data-action="close-info-modal"><section class="record-modal supplement-modal" role="dialog" aria-modal="true" aria-labelledby="supplement-title" data-modal-content><button class="modal-close" data-action="close-info-modal" aria-label="關閉">${icon("close")}</button><p class="eyebrow">COMMUNITY CONTRIBUTION</p><h2 id="supplement-title">補充店家資訊</h2><p class="record-modal-copy">${escapeHtml(restaurant.name)}｜只補上空白資料，已有內容會保留。</p><form id="restaurant-info-form" data-restaurant-id="${escapeHtml(restaurant.id)}">
    ${missingCoordinates ? `<fieldset class="supplement-group"><legend>地圖座標 <small>選填</small></legend><p>在地圖長按店家位置可取得座標；補上後即可估算步行距離，不知道時可略過。</p><div class="supplement-grid"><label class="field-label" for="restaurant-latitude">緯度<input class="text-input" id="restaurant-latitude" name="latitude" type="number" min="-90" max="90" step="any" value="${restaurant.latitude ?? ""}" placeholder="例如 24.9683"></label><label class="field-label" for="restaurant-longitude">經度<input class="text-input" id="restaurant-longitude" name="longitude" type="number" min="-180" max="180" step="any" value="${restaurant.longitude ?? ""}" placeholder="例如 121.1944"></label></div></fieldset>` : ""}
    ${!restaurant.scope ? `<fieldset class="supplement-group"><legend>店家區域 <small>選填</small></legend><select class="text-input" name="scope"><option value="">選擇區域</option>${scopeOptions.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></fieldset>` : ""}
    ${!(restaurant.categories || []).length ? `<fieldset class="supplement-group"><legend>餐點類型 <small>可複選</small></legend><div class="supplement-options">${categoryOptions.map(([value, label]) => `<label class="supplement-check"><input type="checkbox" name="categories" value="${value}"><span>${label}</span></label>`).join("")}</div></fieldset>` : ""}
    ${missingPrice ? `<fieldset class="supplement-group"><legend>每人價位 <small>選填</small></legend><div class="supplement-grid"><label class="field-label" for="restaurant-price-min">最低價<input class="text-input" id="restaurant-price-min" name="priceMin" type="number" min="1" step="1" value="${restaurant.priceMin ?? ""}" placeholder="例如 80"></label><label class="field-label" for="restaurant-price-max">最高價<input class="text-input" id="restaurant-price-max" name="priceMax" type="number" min="1" step="1" value="${restaurant.priceMax ?? ""}" placeholder="例如 150"></label></div></fieldset>` : ""}
    ${!restaurant.openingHours ? `<fieldset class="supplement-group"><legend>營業時間 <small>選填</small></legend><div class="supplement-options">${days.map((day, value) => `<label class="supplement-check"><input type="checkbox" name="days" value="${value}"><span>${day}</span></label>`).join("")}</div><div class="supplement-grid"><label class="field-label" for="restaurant-open">開始時間<input class="text-input" id="restaurant-open" name="open" type="time"></label><label class="field-label" for="restaurant-close">結束時間<input class="text-input" id="restaurant-close" name="close" type="time"></label></div></fieldset>` : ""}
    ${missingDescription ? `<fieldset class="supplement-group"><legend>店家介紹 <small>選填</small></legend><textarea class="text-input supplement-textarea" name="shortDescription" maxlength="300" placeholder="介紹招牌餐點或其他特色"></textarea></fieldset>` : ""}
    <p class="form-footnote">資料目前儲存在此瀏覽器；其他裝置尚未同步。</p><div class="modal-actions"><button type="button" class="button button-outline" data-action="close-info-modal">取消</button><button type="submit" class="button button-dark">儲存補充資料</button></div></form></section></div>`;
}
function recordModal({ record = null, restaurantId = "" } = {}) {
  const title = record ? "修改用餐紀錄" : "記下這一餐";
  const time = record ? toLocalDateTimeValue(new Date(record.eatenAt)) : toLocalDateTimeValue();
  const restaurant = state.restaurants.find((item) => item.id === (record?.restaurantId || restaurantId));
  const options = state.restaurants.map((item) => `<option value="${escapeHtml(item.id)}" ${restaurant?.id === item.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("");
  return `<div class="modal-backdrop" data-action="close-record-modal"><section class="record-modal" role="dialog" aria-modal="true" aria-labelledby="record-modal-title" data-modal-content><button class="modal-close" data-action="close-record-modal" aria-label="關閉">${icon("close")}</button><span class="record-modal-icon">${icon("plate")}</span><p class="eyebrow">MEAL JOURNAL</p><h2 id="record-modal-title">${title}</h2><p class="record-modal-copy">只會儲存在你的個人用餐紀錄中。</p><form id="record-form" data-record-id="${escapeHtml(record?.id || "")}"><label class="field-label" for="record-restaurant">吃了哪一間</label><select class="text-input" id="record-restaurant" name="restaurantId" required><option value="">選擇店家</option>${options}</select><label class="field-label" for="record-time">用餐日期與時間</label><input class="text-input" id="record-time" name="eatenAt" type="datetime-local" value="${time}" required><p class="form-footnote">時間以台灣時間（Asia/Taipei）記錄。</p><div class="modal-actions"><button type="button" class="button button-outline" data-action="close-record-modal">取消</button><button type="submit" class="button button-dark">${record ? "儲存修改" : "確認已吃"}</button></div></form></section></div>`;
}
function assistantContext() {
  const restaurants = state.restaurants.slice(0, 80).map((restaurant) => {
    const open = isRestaurantOpen(restaurant);
    return {
      name: restaurant.name,
      address: restaurant.address,
      area: SCOPE_LABELS[restaurant.scope] || "中大周邊",
      categories: (restaurant.categories || []).map((category) => CATEGORY_LABELS[category] || category),
      price: money(restaurant),
      walkMinutes: restaurant.walkMinutes ?? null,
      openNow: open === null ? "未知" : open ? "營業中" : "休息中",
      openingHours: restaurant.openingHours ? `${restaurant.openingHours.open}–${restaurant.openingHours.close}` : "未提供",
      details: restaurant.shortDescription || "",
    };
  });
  const recentRecords = state.records
    .filter((record) => Date.now() - new Date(record.eatenAt).getTime() <= RECENT_WINDOW_MS)
    .slice(0, 12)
    .map((record) => ({ restaurant: record.restaurantNameSnapshot, eatenAt: formatTaipeiDate(new Date(record.eatenAt)) }));
  return { campus: "國立中央大學，桃園市中壢區", restaurants, recentMealRecords: recentRecords };
}
function assistantView() {
  const assistantConfigured = Boolean(firebaseConfig.appCheckSiteKey?.trim());
  const transcript = state.assistant.messages.length
    ? state.assistant.messages.map((message) => `<div class="ai-message ai-message-${message.role}"><span class="ai-message-label">${message.role === "user" ? "你" : "午餐助手"}</span><p>${escapeHtml(message.text)}</p></div>`).join("")
    : `<div class="ai-welcome"><span class="ai-welcome-icon">${icon("sparkle")}</span><b>嗨，我可以幫你挑午餐。</b><p>我會參考店家資料和最近 3 天的用餐紀錄。</p></div>`;
  const setupNote = !assistantConfigured
    ? `<p class="ai-setup-note">AI 尚未完成設定。請先在 Firebase Console 的 App Check 使用 Fraud Defense (reCAPTCHA Enterprise) 註冊此 Web App，再將網站金鑰填入 <code>src/firebase-config.js</code> 的 <code>appCheckSiteKey</code>。密鑰只填在 Firebase Console。此免費額度每月最多 10,000 次評估，沒有連結帳單時超額請求會停止。</p>`
    : `<p class="ai-privacy-note">送出後，店家資料與最近 3 天的用餐紀錄會提供給 AI 生成建議。</p>`;
  const suggestions = !assistantConfigured || state.assistant.messages.length ? "" : `<div class="ai-suggestions"><button type="button" data-action="assistant-prompt" data-prompt="推薦一間現在營業、步行 10 分鐘內的店。">找間近一點的</button><button type="button" data-action="assistant-prompt" data-prompt="依照目前資料，推薦一間價格較親民的店。">想吃平價一點</button></div>`;
  const errorNote = assistantConfigured ? state.assistant.error : "";
  return `<section class="ai-panel" role="dialog" aria-modal="false" aria-labelledby="ai-title"><header class="ai-panel-header"><span class="ai-avatar">${icon("sparkle")}</span><div><h2 id="ai-title">午餐 AI 助手</h2><p>依照中大周邊店家資料回答</p></div><button class="ai-close" type="button" data-action="assistant-close" aria-label="關閉助手">${icon("close")}</button></header><div class="ai-transcript" id="ai-transcript" aria-live="polite">${transcript}${state.assistant.busy ? `<div class="ai-typing" role="status"><i></i><i></i><i></i><span>正在整理建議</span></div>` : ""}</div>${errorNote ? `<p class="ai-error" role="alert">${escapeHtml(errorNote)}</p>` : ""}${setupNote}${suggestions}<form class="ai-composer" id="ai-form"><label class="sr-only" for="ai-input">傳訊息給午餐助手</label><input id="ai-input" name="message" maxlength="1000" placeholder="${assistantConfigured ? "問問今天適合吃什麼…" : "完成 App Check 設定後即可提問"}" autocomplete="off" ${state.assistant.busy || !assistantConfigured ? "disabled" : ""}><button type="submit" aria-label="送出訊息" ${state.assistant.busy || !assistantConfigured ? "disabled" : ""}>${icon("arrow")}</button></form></section>`;
}
function assistantWidget() {
  return `<div class="ai-widget">${state.assistant.open ? assistantView() : ""}<button class="ai-launcher ${state.assistant.open ? "is-open" : ""}" type="button" data-action="assistant-open" aria-expanded="${state.assistant.open}" aria-label="${state.assistant.open ? "關閉午餐 AI 助手" : "開啟午餐 AI 助手"}">${state.assistant.open ? icon("close") : `${icon("sparkle")}<span>問 AI</span>`}</button></div>`;
}
async function sendAssistantMessage(rawMessage) {
  const message = String(rawMessage || "").trim();
  if (!message || state.assistant.busy) return;
  if (!firebaseConfig.appCheckSiteKey?.trim()) return;
  state.assistant.messages.push({ role: "user", text: message });
  state.assistant.error = "";
  state.assistant.busy = true;
  state.assistant.open = true;
  render();
  document.querySelector("#ai-transcript")?.scrollTo({ top: 999999, behavior: "smooth" });
  try {
    if (!state.assistant.service) {
      const { createFirebaseAiAssistant } = await import("./services/firebase-ai-assistant.js?v=restaurant-info-2026-12-11");
      state.assistant.service = await createFirebaseAiAssistant(firebaseConfig);
    }
    const response = await state.assistant.service.sendMessage(message, assistantContext());
    state.assistant.messages.push({ role: "assistant", text: response || "我目前沒有整理出合適的回覆，請換個方式問我。" });
  } catch (error) {
    const messageText = error?.message || "AI 服務暫時無法回應，請稍後再試。";
    state.assistant.error = error?.code === "ai/blocked-response"
      ? "AI 無法處理這次提問，請換個問法再試。"
      : error?.code === "ai/max-tokens"
        ? "AI 回覆超過目前的輸出限制，請換個簡短問法再試。"
      : error?.code === "ai/empty-response"
        ? "AI 這次沒有產生文字回覆，請稍後再試；如果持續發生，請回報管理者檢查 AI 服務。"
        : messageText.includes("尚未設定 Firebase App Check")
      ? messageText
      : /429|quota|resource-exhausted/i.test(messageText)
        ? "AI 服務目前達到使用上限，請稍後再試。"
        : /app.?check|attestation|permission.denied|403/i.test(messageText)
          ? "AI 服務未通過 App Check 驗證。請確認網站金鑰已註冊、網域已加入，並在 Firebase Console 啟用 Firebase AI Logic。"
          : "AI 暫時沒有回應。請確認 Firebase AI Logic 已啟用、網路連線正常後再試。";
  } finally {
    state.assistant.busy = false;
    render();
    document.querySelector("#ai-transcript")?.scrollTo({ top: 999999, behavior: "smooth" });
    document.querySelector("#ai-input")?.focus();
  }
}
function render() {
  document.documentElement.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", state.theme === "dark" ? "#191b19" : "#f8f4ed");
  if (!state.user) { app.innerHTML = loginView(); return; }
  const views = { home: homeView, explore: exploreView, history: historyView, add: addView };
  const page = (views[state.page] || homeView)();
  app.innerHTML = `<div class="app-shell"><header class="site-header"><a class="brand" href="#home" data-action="navigate" data-page="home"><span class="brand-mark">食</span><span>吃什麼</span><small>NCU FOOD FINDER</small></a><nav class="desktop-nav" aria-label="主要導覽">${navItem("home", "今天吃什麼", "home")}${navItem("explore", "找店家", "search")}${navItem("history", "用餐紀錄", "history")}${navItem("add", "分享店家", "plus")}</nav><div class="user-menu"><span class="user-avatar">${escapeHtml(initials(state.user.displayName))}</span><span class="user-name">${escapeHtml(state.user.displayName)}</span>${themeToggle()}<button class="logout-button" data-action="logout" title="登出" aria-label="登出">${icon("logout")}</button></div></header>${page}<nav class="mobile-nav" aria-label="主要導覽">${navItem("home", "推薦", "home")}${navItem("explore", "找店", "search")}${navItem("history", "紀錄", "history")}${navItem("add", "分享", "plus")}</nav>${detailView()}${state.modal === "record" ? recordModal(state.modalOptions || {}) : state.modal === "restaurant-info" ? restaurantInfoModal(state.modalOptions?.restaurantId) : ""}<footer class="site-footer"><span>吃什麼 <i>·</i> 中央大學校園周邊</span><span>推薦距離皆為估算值</span></footer></div>${assistantWidget()}`;
  if (state.page === "explore") { renderExploreResults(); }
  hydratePhotoTiles();
}
async function hydratePhotoTiles() {
  for (const tile of document.querySelectorAll(".menu-photo-tile[data-photo-id]")) {
    const url = await photoStorage.getObjectUrl(tile.dataset.photoId).catch(() => null);
    if (url && tile.isConnected) tile.innerHTML = `<img src="${url}" alt="店家菜單照片">`;
  }
}
function generateBatch({ reset = false, excludeRecent = true } = {}) {
  if (reset) { state.seenIds.clear(); state.exhausted = false; }
  const result = recommendBatch(state.restaurants, state.records, { excludeRecent, excludeIds: [...state.seenIds], limit: 3 });
  state.recentExclusionBlocked = excludeRecent && result.totalCandidates === 0 && recommendBatch(state.restaurants, state.records, { excludeRecent: false, limit: 1 }).totalCandidates > 0;
  state.batch = result.items;
  result.items.forEach((restaurant) => state.seenIds.add(restaurant.id));
  state.lastBatchTotal = result.totalCandidates;
  state.activeExcludeRecent = excludeRecent;
}
function refresh() {
  const remaining = recommendBatch(state.restaurants, state.records, { excludeRecent: state.activeExcludeRecent !== false, excludeIds: [...state.seenIds], limit: 3 });
  if (!remaining.items.length) {
    state.batch = [];
    state.exhausted = true;
  } else {
    state.exhausted = false;
    state.batch = remaining.items;
    remaining.items.forEach((restaurant) => state.seenIds.add(restaurant.id));
  }
  render();
}
function currentFilters(form) {
  const data = new FormData(form);
  const price = data.get("price");
  const priceBands = { under100: { key: "under100", min: null, max: 100 }, "100to150": { key: "100to150", min: 101, max: 150 }, over150: { key: "over150", min: 151, max: null } };
  return { keyword: data.get("keyword") || "", scopes: data.getAll("scope"), categories: data.getAll("category"), maxWalkMinutes: data.get("walk") ? Number(data.get("walk")) : null, priceBand: priceBands[price] || null, excludeRecent: data.has("excludeRecent") };
}
function refreshSearchResults() { state.filters = currentFilters(document.querySelector("#filter-form")); renderExploreResults(); }
function openRecordModal(options = {}) { state.modal = "record"; state.modalOptions = options; render(); document.querySelector("#record-restaurant")?.focus(); }
function openRestaurantInfoModal(restaurantId) { state.modal = "restaurant-info"; state.modalOptions = { restaurantId }; render(); document.querySelector("#restaurant-info-form input, #restaurant-info-form select, #restaurant-info-form textarea")?.focus(); }
function closeDetail() { state.detailId = null; render(); }
function closeRecordModal() { state.modal = null; render(); }
async function uploadPhoto(restaurantId, file) {
  const validation = validateMenuPhoto(file);
  if (!validation.valid) throw new Error(validation.message);
  const metadata = await photoStorage.save(restaurantId, file);
  try { repository.addPhotoIndex(restaurantId, metadata, state.user.uid); }
  catch (error) { await photoStorage.delete(metadata.id).catch(() => {}); throw error; }
  loadData();
}

app.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id, page, prompt } = button.dataset;
  const modalBackdrop = event.target.closest(".modal-backdrop");
  if (button.matches("[data-modal-content]") || (event.target.closest("[data-modal-content]") && button === modalBackdrop)) return;
  try {
    if (action === "toggle-theme") {
      state.theme = state.theme === "dark" ? "light" : "dark";
      themePreference.set(state.theme);
      render();
    } else if (action === "assistant-open") {
      state.assistant.open = !state.assistant.open;
      render();
      if (state.assistant.open) document.querySelector("#ai-input")?.focus();
    } else if (action === "assistant-close") {
      state.assistant.open = false;
      render();
    } else if (action === "assistant-prompt") {
      await sendAssistantMessage(prompt);
    } else if (action === "login") {
      state.busy = true; state.loginError = ""; render();
      try { await auth.signIn(); }
      catch (error) { state.busy = false; state.loginError = error.message || "登入失敗，請確認網路後重試。"; render(); return; }
      state.user = auth.getCurrentUser(); state.page = "home"; state.busy = false;
      try { loadData(); generateBatch({ reset: true }); state.loadError = ""; }
      catch (error) { state.loadError = error.message || "資料載入失敗，請重新載入。"; }
      render();
    } else if (action === "logout") {
      await auth.signOut(); state.user = null; state.detailId = null; state.modal = null; state.records = []; state.restaurants = []; state.batch = []; state.seenIds.clear(); state.loadError = ""; state.assistant = { open: false, busy: false, error: "", messages: [], service: null }; render();
    } else if (action === "navigate") {
      state.page = page; state.detailId = null; state.modal = null; render();
    } else if (action === "refresh") refresh();
    else if (action === "detail") { state.detailId = id; state.modal = null; render(); }
    else if (action === "close-detail") closeDetail();
    else if (action === "close-record-modal") closeRecordModal();
    else if (action === "close-info-modal") closeRecordModal();
    else if (action === "select") { closeDetail(); showToast(`已選擇「${state.restaurants.find((item) => item.id === id)?.name || "這間店"}」，吃完後再建立用餐紀錄。`); }
    else if (action === "record-eaten") openRecordModal({ restaurantId: id });
    else if (action === "supplement-info") openRestaurantInfoModal(id);
    else if (action === "relax-recent") { state.filters.excludeRecent = false; state.activeExcludeRecent = false; generateBatch({ reset: true, excludeRecent: false }); render(); }
    else if (action === "restart-recommendations") { generateBatch({ reset: true, excludeRecent: state.activeExcludeRecent !== false }); render(); }
    else if (action === "retry-load") {
      try { state.loadError = ""; loadData(); generateBatch({ reset: true }); render(); }
      catch (error) { state.loadError = error.message || "資料載入失敗，請稍後重試。"; render(); }
    }
    else if (action === "clear-filters") { state.filters = { keyword: "", scopes: [], categories: [], maxWalkMinutes: null, priceBand: null, excludeRecent: false }; render(); }
    else if (action === "clear-keyword") { state.filters.keyword = ""; render(); }
    else if (action === "new-record") openRecordModal();
    else if (action === "edit-record") { const record = state.records.find((item) => item.id === id); if (record) openRecordModal({ record }); }
    else if (action === "delete-record") {
      if (window.confirm("確定要刪除這筆用餐紀錄嗎？")) { repository.deleteMealRecord(state.user.uid, id); loadData(); generateBatch({ reset: true, excludeRecent: state.activeExcludeRecent !== false }); render(); showToast("用餐紀錄已刪除。", "success"); }
    }
  } catch (error) { state.busy = false; showToast(error.message || "操作失敗，請稍後再試。", "error"); render(); }
});

app.addEventListener("input", (event) => {
  if (event.target.name === "keyword") {
    const form = event.target.form;
    state.filters = currentFilters(form);
    const clear = form.querySelector(".search-clear");
    clear.classList.toggle("is-visible", Boolean(event.target.value));
    renderExploreResults();
  }
  if (event.target.id === "new-menu-photo") document.querySelector("#new-photo-label").textContent = event.target.files[0]?.name || "選擇菜單照片";
});
app.addEventListener("change", (event) => {
  if (event.target.id === "new-menu-photo") document.querySelector("#new-photo-label").textContent = event.target.files[0]?.name || "選擇菜單照片";
  if (event.target.form?.id === "filter-form") refreshSearchResults();
  if (event.target.matches("[data-role='detail-photo']")) {
    const file = event.target.files[0];
    if (!file) return;
    const restaurantId = state.detailId;
    uploadPhoto(restaurantId, file).then(() => { state.detailId = restaurantId; render(); showToast("菜單照片已補上。", "success"); }).catch((error) => showToast(error.message || "照片上傳失敗，請重試。", "error"));
  }
});
app.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  try {
    if (form.id === "filter-form") { refreshSearchResults(); }
    else if (form.id === "ai-form") {
      const input = form.elements.message;
      const message = input.value.trim();
      if (message && !state.assistant.busy) await sendAssistantMessage(message);
    }
    else if (form.id === "add-restaurant-form") {
      const data = new FormData(form);
      const file = form.querySelector("#new-menu-photo").files[0];
      if (file) { const validation = validateMenuPhoto(file); if (!validation.valid) throw new Error(validation.message); }
      const restaurant = repository.addRestaurant({ name: data.get("name"), address: data.get("address") }, state.user.uid);
      let photoFailed = false;
      if (file) { try { await uploadPhoto(restaurant.id, file); } catch { photoFailed = true; } }
      loadData(); state.page = "explore"; state.filters = { keyword: restaurant.name, scopes: [], categories: [], maxWalkMinutes: null, priceBand: null, excludeRecent: false }; render();
      showToast(photoFailed ? "店家已新增；菜單照片上傳失敗，請到店家資訊重新選取照片。" : "店家已新增，可立即搜尋與選擇。", photoFailed ? "error" : "success");
    } else if (form.id === "record-form") {
      const data = new FormData(form);
      const eatenAt = taipeiDateTimeFromInput(data.get("eatenAt"));
      if (!eatenAt) throw new Error("請選擇有效的用餐日期與時間。");
      if (new Date(eatenAt).getTime() > Date.now()) throw new Error("用餐時間不能晚於現在。");
      if (form.dataset.recordId) repository.updateMealRecord(state.user.uid, form.dataset.recordId, { restaurantId: data.get("restaurantId"), eatenAt });
      else {
        const restaurant = state.restaurants.find((item) => item.id === data.get("restaurantId"));
        repository.createMealRecord(state.user.uid, restaurant, eatenAt);
      }
      loadData(); state.modal = null; state.detailId = null; generateBatch({ reset: true, excludeRecent: state.activeExcludeRecent !== false }); render(); showToast(form.dataset.recordId ? "用餐紀錄已更新。" : "用餐紀錄已新增。", "success");
    } else if (form.id === "restaurant-info-form") {
      const data = new FormData(form);
      const restaurantId = form.dataset.restaurantId;
      repository.supplementRestaurantInfo(restaurantId, {
        latitude: data.get("latitude"),
        longitude: data.get("longitude"),
        scope: data.get("scope"),
        categories: data.getAll("categories"),
        priceMin: data.get("priceMin"),
        priceMax: data.get("priceMax"),
        days: data.getAll("days"),
        open: data.get("open"),
        close: data.get("close"),
        shortDescription: data.get("shortDescription"),
      }, state.user.uid);
      loadData(); state.modal = null; render(); showToast("店家資訊已補充。", "success");
    }
  } catch (error) { showToast(error.message || "資料儲存失敗，請重試。", "error"); }
});

if (state.user) {
  try { loadData(); generateBatch({ reset: true }); }
  catch (error) { state.loadError = error.message || "資料載入失敗，請稍後重試。"; }
}
render();
