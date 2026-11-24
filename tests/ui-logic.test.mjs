// Tests for browser-side logic that doesn't need a browser: hotkeys and gestures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { actionFor, EXPRESSION_KEYS } from "../public/hotkeys.js";
import { createGestureFilter, GESTURE_ACTIONS } from "../public/gestures.js";
import { EMOTION_TO_EXPRESSION } from "../public/host.js";

test("number keys pick expressions, letters trigger moves", () => {
  assert.deepEqual(actionFor({ key: "2" }), { type: "expression", name: "smile" });
  assert.deepEqual(actionFor({ key: "9" }), { type: "expression", name: "angry" });
  assert.deepEqual(actionFor({ key: "q" }), { type: "move", name: "nod" });
  assert.deepEqual(actionFor({ key: "W" }), { type: "move", name: "shake" });
  assert.deepEqual(actionFor({ key: "0" }), { type: "reset" });
  assert.deepEqual(actionFor({ key: "?" }), { type: "help" });
  assert.equal(actionFor({ key: "s", ctrlKey: true }), null, "leaves Ctrl+S to the editor");
  assert.equal(actionFor({ key: "x" }), null);
  assert.equal(EXPRESSION_KEYS.length, 9);
});

test("a gesture must be held for 3 frames and doesn't repeat within the cooldown", () => {
  const f = createGestureFilter({ need: 3, minScore: 0.6, cooldownMs: 1500 });
  assert.equal(f("Thumb_Up", 0.9, 0), null);
  assert.equal(f("Thumb_Up", 0.9, 100), null);
  assert.equal(f("Thumb_Up", 0.9, 200), "Thumb_Up");
  assert.equal(f("Thumb_Up", 0.9, 300), null, "cooldown");
  assert.equal(f("Thumb_Up", 0.4, 400), null, "low confidence resets");
  assert.equal(f("None", 0.99, 500), null);
  for (const t of [2000, 2100]) f("Victory", 0.8, t);
  assert.equal(f("Victory", 0.8, 2200), "Victory");
});

test("every gesture and emotion maps to an expression the editor knows", () => {
  const known = new Set(EXPRESSION_KEYS);
  for (const a of Object.values(GESTURE_ACTIONS)) assert.ok(known.has(a.expression), a.expression);
  for (const e of Object.values(EMOTION_TO_EXPRESSION)) assert.ok(known.has(e), e);
});
