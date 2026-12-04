const THEME_KEY = "what-to-eat:theme:v1";
const VALID_THEMES = new Set(["light", "dark"]);

export class ThemePreference {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
  }

  get() {
    try {
      const saved = this.storage?.getItem(THEME_KEY);
      return VALID_THEMES.has(saved) ? saved : "light";
    } catch {
      return "light";
    }
  }

  set(theme) {
    if (!VALID_THEMES.has(theme)) return false;
    try {
      this.storage?.setItem(THEME_KEY, theme);
      return true;
    } catch {
      return false;
    }
  }
}
