import test from "node:test";
import assert from "node:assert/strict";
import { createFirebaseAiAssistant, readAssistantAnswer } from "../src/services/firebase-ai-assistant.js";

test("Firebase AI assistant refuses to initialize without an App Check site key", async () => {
  await assert.rejects(
    createFirebaseAiAssistant({ projectId: "project-b-a2780", appCheckSiteKey: " " }),
    /尚未設定 Firebase App Check 的 reCAPTCHA Enterprise 網站金鑰/,
  );
});

test("AI assistant returns trimmed response text", () => {
  assert.equal(readAssistantAnswer({ text: () => "  今天可以吃飯。  " }), "今天可以吃飯。");
});

test("AI assistant extracts text from candidate parts if the text accessor is empty", () => {
  assert.equal(
    readAssistantAnswer({
      text: () => "",
      candidates: [{ content: { parts: [{ text: "候選回覆" }] }, finishReason: "STOP" }],
    }),
    "候選回覆",
  );
});

test("AI assistant reports an empty model response instead of a fake answer", () => {
  assert.throws(
    () => readAssistantAnswer({ text: () => "", candidates: [{ finishReason: "STOP" }] }),
    (error) => error.code === "ai/empty-response",
  );
});

test("AI assistant identifies a model-blocked response", () => {
  assert.throws(
    () => readAssistantAnswer({ text: () => "", promptFeedback: { blockReason: "SAFETY" } }),
    (error) => error.code === "ai/blocked-response",
  );
});

test("AI assistant identifies when the model exhausts its output token limit", () => {
  assert.throws(
    () => readAssistantAnswer({ text: () => "", candidates: [{ finishReason: "MAX_TOKENS" }] }),
    (error) => error.code === "ai/max-tokens",
  );
});
