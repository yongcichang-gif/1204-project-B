const SESSION_KEY = "what-to-eat:demo-user:v1";

export class MockAuth {
  constructor(storage = globalThis.sessionStorage) {
    this.storage = storage;
  }

  getCurrentUser() {
    try { return JSON.parse(this.storage?.getItem(SESSION_KEY) || "null"); }
    catch { return null; }
  }

  async signIn() {
    // Replaced by Firebase Authentication Google provider in the production adapter.
    const user = {
      uid: "demo-student-01",
      displayName: "中央大學同學",
      email: "demo@ncu.edu.tw",
      photoURL: null,
    };
    this.storage?.setItem(SESSION_KEY, JSON.stringify(user));
    return user;
  }

  async signOut() {
    this.storage?.removeItem(SESSION_KEY);
  }
}
