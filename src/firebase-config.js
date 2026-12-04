// Firebase Web app settings are public client configuration, not service credentials.
// Copy these values from Firebase Console > Project settings > Your apps.
export const firebaseConfig = Object.freeze({
  apiKey: "AIzaSyBf3r1Fj_0RvPEuly6G5eE8g2oK4HdDZSI",
  authDomain: "project-b-a2780.firebaseapp.com",
  projectId: "project-b-a2780",
  appId: "1:242416174168:web:29d7b195d0ba08825af62d",
  // Public reCAPTCHA Enterprise site key registered in Firebase Console > App Check.
  // This is a public web key; never put a secret key or debug token here.
  appCheckSiteKey: "6LcyxT4uAAAAAKT0ZaUNv8WDHpW7qw1ZwbeUpj0p",
});

export function hasFirebaseWebConfig(config = firebaseConfig) {
  return ["apiKey", "authDomain", "projectId", "appId"]
    .every((key) => typeof config?.[key] === "string" && config[key].trim().length > 0);
}
