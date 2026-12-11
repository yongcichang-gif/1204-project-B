# 吃什麼｜中央大學校園周邊

依《吃什麼系統最終規格書》完成的前端版。使用原生 HTML、CSS、JavaScript ES Modules；Google 登入使用 Firebase Authentication，午餐 AI 助手使用 Firebase AI Logic（Gemini 4 Hydrogen）。店家、用餐紀錄與照片目前仍使用模擬服務，尚未連接 Firestore 或 Storage；AI 連線需先完成 Firebase AI Logic 啟用與下方的 App Check 網站金鑰設定。

## 本機預覽

在專案根目錄啟動任一靜態檔案伺服器，例如：

```powershell
python -m http.server 4173
```

開啟 `http://localhost:4173`。直接以 `file://` 開啟不支援 ES Modules。

## 啟用 Google 登入

1. 從 Firebase Console 的 Project settings > Your apps 複製 Web app 的 `apiKey`、`authDomain`、`projectId` 與 `appId` 到 `src/firebase-config.js`。
2. 在 Firebase Console 的 Authentication > Sign-in method 啟用 Google provider。
3. 在 Authentication > Settings > Authorized domains 加入本機的 `localhost`，以及正式網站的 GitHub Pages 網域（不含協定或連接埠）。

Firebase Web app 設定是瀏覽器端公開設定；不可放入服務帳戶私鑰。完成以上設定後，登入頁會改用 Google 登入，其他資料服務仍維持模擬版。

## 啟用午餐 AI 助手

AI 助手使用 Gemini Developer API 的 Gemini 4 Hydrogen 免費層，網站來源驗證使用 Firebase App Check 的 Fraud Defense (reCAPTCHA Enterprise)。Firebase AI Logic 與 Gemini Developer API 已在 `project-b-a2780` 啟用，網站金鑰已限制於 `yongcichang-gif.github.io`，並設定在 `src/firebase-config.js`。這是公開網站金鑰；reCAPTCHA 密鑰不放進程式碼。

專案保持 Spark，未連結 Cloud Billing。Gemini 免費層及 App Check 每月 10,000 次評估額度依 Google 當前方案為準；超過可用額度時，因為沒有帳單帳戶，服務會停止請求而不會自動扣款。App Check Replay Protection 與 AI monitoring 維持關閉。若要在本機 `localhost` 測試，需在 Firebase Console > App Check > Apps 為本機註冊 debug token；不要把 debug token 寫入程式或提交到 Git。

助手只使用目前店家資料和最近 3 天的用餐紀錄，不會把 Google 帳號資料傳給模型。這兩類資料會隨提問傳送給 Gemini，用於產生當次建議。尚未填入網站金鑰時，聊天介面會顯示設定提示而不送出模型請求。

## 功能

- 模擬登入／登出
- Firebase Authentication Google 登入 adapter（填入 Web app 設定並啟用 provider 後生效）
- 規則式推薦、換一批、店家資訊
- 店名搜尋、校內／校外、距離、類型、價位、近期用餐篩選
- 使用者可直接新增店家；新增後立即出現在店家清單與推薦候選
- 店家詳情可補充缺少的座標、區域、餐點類型、價位、營業時間與介紹
- 模擬照片儲存（IndexedDB），店家及紀錄資料儲存（localStorage）
- 私人用餐紀錄新增、修改、刪除
- RWD：手機底部導覽與桌面版導覽
- 深色／淺色主題切換，偏好儲存在瀏覽器
- Firebase AI Logic 午餐助手，參照店家資料與近期紀錄進行多輪對話

## 程式分層

- `src/main.js`：畫面呈現、導覽及互動流程
- `src/domain`：距離、營業時間、推薦及篩選規則
- `src/services`：Firebase Auth、Firebase AI Logic 及可替換的模擬資料、設定與照片存取服務
- `src/data/seed-data.js`：餐廳示範資料
- `styles.css`：桌面與行動版樣式

## 測試

```powershell
node --test
```

測試涵蓋距離估算、營業時段、台北時間轉換、72 小時排除、推薦去重、條件篩選、模擬登入與資料隔離、用餐紀錄維護、使用者直接新增店家，以及照片類型與大小驗證。前端畫面流程亦以瀏覽器操作驗證。

正式串接時以 Firebase Authentication、Cloud Firestore 與 Firebase Storage adapter 取代 `src/services` 中的 mock service；UI 與推薦規則位於獨立模組。
