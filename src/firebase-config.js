// Firebase Web app settings are public client configuration, not service credentials.
// Copy these values from Firebase Console > Project settings > Your apps.
export const firebaseConfig = Object.freeze({
  apiKey: "",
  authDomain: "",
  projectId: "",
  appId: "",
});

export function hasFirebaseWebConfig(config = firebaseConfig) {
  return ["apiKey", "authDomain", "projectId", "appId"]
    .every((key) => typeof config?.[key] === "string" && config[key].trim().length > 0);
}
