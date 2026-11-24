// Tests for the English translation layer (public/i18n.js + public/i18n-en.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function load(lang) {
  const window = {};
  const ctx = {
    window,
    globalThis: window,
    navigator: { language: lang === "zh" ? "zh-CN" : "en-AU" },
    localStorage: { getItem: () => lang, setItem() {} },
    location: { search: "" },
    document: { readyState: "loading", addEventListener() {}, documentElement: {}, title: "" },
    URLSearchParams,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
  };
  ctx.window.window = window;
  vm.createContext(ctx);
  for (const f of ["public/i18n-en.js", "public/i18n.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx);
  return window.I18N;
}

test("translates whole phrases, fragments and patterns into English", () => {
  const I = load("en");
  assert.equal(I.tr("导入配音"), "Import voice");
  assert.equal(I.tr("  保存  "), "  Save  ");
  assert.equal(I.tr("14 个独立像素层 · 4 个嘴型差分"), "14 separate pixel layers · 4 mouth variants");
  assert.equal(I.tr("选择头部"), "Select Head");
  assert.equal(I.tr("大肥鱼1号 · 本地补绘实测"), "Big Fat Fish No.1 · local redraw test");
  assert.equal(I.tr("Already English"), "Already English");
});

test("leaves text alone in Chinese mode", () => {
  const I = load("zh");
  assert.equal(I.lang, "zh");
  assert.equal(I.tr("导入配音"), "导入配音");
});

test("keyed strings fill placeholders and fall back to English", () => {
  const I = load("en");
  I.add({ "x.hello": { en: "Hello {name}", zh: "你好 {name}" }, "x.only": { en: "Only English" } });
  assert.equal(I.t("x.hello", { name: "Sam" }), "Hello Sam");
  assert.equal(load("zh").t("x.missing"), "x.missing");
});

test("every Chinese phrase written in the editor's HTML has a translation", () => {
  const I = load("en");
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const phrases = [...html.matchAll(/>([^<>]*[一-鿿][^<>]*)</g)].map((m) => m[1].trim()).filter(Boolean);
  const attrs = [...html.matchAll(/(?:title|aria-label|placeholder)="([^"]*[一-鿿][^"]*)"/g)].map((m) => m[1]);
  const untranslated = [...phrases, ...attrs].filter((p) => /[一-鿿]/.test(I.tr(p)));
  assert.deepEqual(untranslated, []);
});

test("dictionary has no empty translations", () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "public/i18n-en.js"), "utf8"), { window });
  const empty = Object.entries(window.RUIC_EN).filter(([k, v]) => !v && !["项", "位"].includes(k));
  assert.deepEqual(empty, []);
});
