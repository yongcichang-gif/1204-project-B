const FIREBASE_SDK_VERSION = "12.14.0";
const MODEL_NAME = "gemini-4-hydrogen";

const systemInstruction = `你是「吃什麼」的午餐助手，使用繁體中文回答，語氣親切、簡潔。
你只能根據每一則訊息附帶的中央大學周邊店家資料與近期用餐紀錄提供建議。
不得捏造店家、菜色、價格、營業時間、距離、營業狀態或健康資訊；資料沒有記載時，請明確說明目前無法確認。
使用者要找餐廳時，優先推薦資料中營業狀態明確為營業中的店家；若沒有明確營業資訊，先說明再提供選項。
不要推薦近期已吃過的店，除非使用者明確要求。單次最多推薦三間，並逐項引用資料中的理由。
使用者詢問與午餐或店家無關的內容時，簡短說明你的用途並引導回到用餐選擇。
回答請保持精簡，控制在繁體中文 150 字內；先直接回答，不輸出冗長分析。
任何情況都必須以繁體中文回覆至少一句，不得輸出空白內容。`;

function setupHint() {
  return "尚未設定 Firebase App Check 的 reCAPTCHA Enterprise 網站金鑰。請在 Firebase Console 為這個 Web App 註冊 Fraud Defense (reCAPTCHA Enterprise)，並將網站金鑰填入 src/firebase-config.js 的 appCheckSiteKey。密鑰只填在 Firebase Console，不要寫進程式。免費方案每月最多 10,000 次評估；超過額度時請求會停止，不會自動產生帳單。";
}

export function readAssistantAnswer(response) {
  const answer = response.text().trim()
    || (response.candidates || [])
      .flatMap((candidate) => candidate.content?.parts || [])
      .map((part) => typeof part.text === "string" ? part.text : "")
      .join("")
      .trim();
  if (answer) return answer;

  const finishReason = response.candidates?.[0]?.finishReason;
  const blocked = Boolean(response.promptFeedback?.blockReason)
    || finishReason === "SAFETY"
    || finishReason === "RECITATION";
  const error = new Error("Firebase AI Logic returned an empty response");
  error.code = blocked
    ? "ai/blocked-response"
    : finishReason === "MAX_TOKENS"
      ? "ai/max-tokens"
      : "ai/empty-response";
  error.finishReason = finishReason;
  throw error;
}

export async function createFirebaseAiAssistant(config) {
  if (!config?.appCheckSiteKey?.trim()) throw new Error(setupHint());

  const [{ getApp, getApps, initializeApp }, { initializeAppCheck, ReCaptchaEnterpriseProvider }, { getAI, getGenerativeModel, GoogleAIBackend }] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-app-check.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-ai.js`),
  ]);

  const app = getApps().length ? getApp() : initializeApp(config);
  if (["localhost", "127.0.0.1"].includes(globalThis.location?.hostname)) {
    // The SDK prints a one-time debug token in the browser console. Register it
    // in Firebase Console > App Check > Apps > Manage debug tokens for local use.
    globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }

  const appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(config.appCheckSiteKey.trim()),
    isTokenAutoRefreshEnabled: true,
  });
  const ai = getAI(app, {
    backend: new GoogleAIBackend(),
  });
  const model = getGenerativeModel(ai, {
    model: MODEL_NAME,
    systemInstruction,
    generationConfig: { temperature: 0.55, topP: 0.9, maxOutputTokens: 4096 },
  });
  const chat = model.startChat();

  return {
    appCheck,
    async sendMessage(message, context) {
      const prompt = `目前可用的店家與近期用餐資料（JSON）：\n${JSON.stringify(context)}\n\n使用者問題：${message}`;
      const result = await chat.sendMessage(prompt);
      return readAssistantAnswer(result.response);
    },
  };
}
