import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";

function toAppUser(user) {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName || user.email?.split("@")[0] || "Google 使用者",
    email: user.email || "",
    photoURL: user.photoURL || null,
  };
}

function explainAuthError(error) {
  const messages = {
    "auth/unauthorized-domain": "目前網站網域尚未加入 Firebase Authentication 授權網域，請在 Firebase Console 的 Authentication 設定中加入 localhost 或正式網站網域。",
    "auth/operation-not-allowed": "Firebase 專案尚未啟用 Google 登入，請在 Authentication > Sign-in method 啟用 Google provider。",
    "auth/popup-blocked": "瀏覽器封鎖了 Google 登入視窗，請允許此網站開啟彈出視窗後重試。",
    "auth/popup-closed-by-user": "Google 登入視窗已關閉，尚未完成登入。",
    "auth/cancelled-popup-request": "登入程序已取消，請重新嘗試。",
    "auth/network-request-failed": "目前無法連線到 Google 登入服務，請檢查網路後重試。",
    "auth/invalid-api-key": "Firebase Web 設定中的 apiKey 無效，請核對 Firebase 專案設定。",
  };
  return new Error(messages[error?.code] || "Google 登入失敗，請稍後重試。", { cause: error });
}

export async function createFirebaseAuth(config) {
  const app = getApps().length ? getApp() : initializeApp(config);
  const auth = getAuth(app);

  // Wait until Firebase has restored any existing browser session before rendering.
  await new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    unsubscribe = onAuthStateChanged(auth, () => {
      unsubscribe();
      resolve();
    }, (error) => {
      unsubscribe();
      reject(explainAuthError(error));
    });
  });

  return {
    getCurrentUser: () => toAppUser(auth.currentUser),
    async signIn() {
      try {
        const result = await signInWithPopup(auth, new GoogleAuthProvider());
        return toAppUser(result.user);
      } catch (error) {
        throw explainAuthError(error);
      }
    },
    async signOut() {
      try {
        await firebaseSignOut(auth);
      } catch (error) {
        throw explainAuthError(error);
      }
    },
  };
}
