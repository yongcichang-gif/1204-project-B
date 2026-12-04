import test from "node:test";
import assert from "node:assert/strict";
import { createFirebaseAiAssistant } from "../src/services/firebase-ai-assistant.js";

test("Firebase AI assistant refuses to initialize without an App Check site key", async () => {
  await assert.rejects(
    createFirebaseAiAssistant({ projectId: "project-b-a2780", appCheckSiteKey: " " }),
    /尚未設定 Firebase App Check 的 reCAPTCHA Enterprise 網站金鑰/,
  );
});
