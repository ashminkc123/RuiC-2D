// RuiC-2D interface language support (English / 中文).
//
// Two mechanisms work together:
//  1. Keyed strings for new features: I18N.add({ key: { en, zh } }) then I18N.t("key").
//  2. The original interface was written with Chinese text inline. Rather than rewrite
//     every template, a translator walks the page (text nodes and a few attributes) and
//     replaces Chinese text using the RUIC_EN dictionary (public/i18n-en.js). A
//     MutationObserver keeps translating as the app re-renders panels and shows toasts.
//
// Load order: i18n-en.js, then this file, both as classic scripts in <head>.
(function () {
  const STORAGE_KEY = "ruic-lang";
  const CJK = "　-〿㐀-鿿＀-￯";
  const HAS_CJK = new RegExp(`[${CJK}]`);
  // A "run" is Chinese text, optionally with short ASCII pieces between Chinese characters
  // (e.g. "大肥鱼1号", "张口 A" is handled by the exact match first).
  const HAN = "\u3400-\u9fff";
  const RUN = new RegExp(`[${HAN}]+(?:[ A-Za-z0-9.+×/-]+[${HAN}]+)*`, "g");
  const STRICT_RUN = new RegExp(`[${HAN}]+`, "g");
  const PUNCT = {
    "，": ", ", "。": ". ", "：": ": ", "；": "; ", "、": ", ", "！": "! ", "？": "? ",
    "（": " (", "）": ")", "「": "“", "」": "”", "『": "“", "』": "”", "…": "…", "　": " ",
  };
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE", "NOSCRIPT"]);
  const ATTRS = ["title", "aria-label", "placeholder", "alt"];

  function detect() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "zh") return saved;
    } catch {}
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "en" || q === "zh") return q;
    return (navigator.language || "en").toLowerCase().startsWith("zh") ? "zh" : "en";
  }

  const lang = detect();
  const dict = window.RUIC_EN || {};
  const keyed = {};
  const missing = new Set();

  // Dynamic strings built from pieces, e.g. aria-label="选择头部".
  const patterns = [
    [/^选择(.+)$/, (m) => "Select " + tr(m[1])],
    [/^显示(.+)$/, (m) => "Show " + tr(m[1])],
    [/^隐藏(.+)$/, (m) => "Hide " + tr(m[1])],
    [/^(.+)局部素材$/, (m) => tr(m[1]) + " asset close-up"],
    [/^第\s*(\d+)\s*项$/, (m) => "Item " + m[1]],
    [/^图层\s*(\d+)$/, (m) => "Layer " + m[1]],
  ];

  function lookup(text) {
    if (Object.prototype.hasOwnProperty.call(dict, text)) return dict[text];
    return null;
  }

  // Translate one piece of Chinese text into English. Returns the input unchanged
  // when the language is Chinese or nothing matches.
  function tr(text) {
    if (lang !== "en" || text == null) return text;
    const s = String(text);
    if (!HAS_CJK.test(s)) return s;
    const lead = s.match(/^\s*/)[0],
      trail = s.match(/\s*$/)[0],
      core = s.trim();
    const exact = lookup(core);
    if (exact !== null) return lead + exact + trail;
    for (const [re, fn] of patterns) {
      const m = core.match(re);
      if (m) {
        const out = fn(m);
        if (!HAS_CJK.test(out)) return lead + out + trail;
      }
    }
    return lead + segments(core) + trail;
  }

  // Fallback: translate each Chinese run separately and tidy the punctuation.
  function segments(s) {
    let out = s.replace(RUN, (run) => {
      const hit = lookup(run);
      if (hit !== null) return " " + hit + " ";
      return run.replace(STRICT_RUN, (r) => {
        const h = lookup(r);
        if (h !== null) return " " + h + " ";
        missing.add(r);
        return r;
      });
    });
    out = out.replace(/[，。：；、！？（）「」『』…　]/g, (c) => PUNCT[c] || c);
    return out
      .replace(/\s+([,.;:!?)”])/g, "$1")
      .replace(/([(“])\s+/g, "$1")
      .replace(/ {2,}/g, " ")
      .trim();
  }

  function translateTextNode(node) {
    const v = node.nodeValue;
    if (!v || !HAS_CJK.test(v)) return;
    const t = tr(v);
    if (t !== v) node.nodeValue = t;
  }

  function translateAttributes(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v && HAS_CJK.test(v)) el.setAttribute(a, tr(v));
    }
    if (el.tagName === "INPUT" && /^(button|submit|reset)$/i.test(el.type) && HAS_CJK.test(el.value))
      el.value = tr(el.value);
  }

  function skipped(el) {
    return el && (SKIP_TAGS.has(el.tagName) || el.closest?.("[data-i18n-skip],[contenteditable]"));
  }

  function translate(root) {
    if (lang !== "en" || !root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      if (!skipped(root.parentElement)) translateTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
    if (root.nodeType === Node.ELEMENT_NODE) {
      if (skipped(root)) return;
      translateAttributes(root);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(n) {
        if (n.nodeType === Node.ELEMENT_NODE)
          return SKIP_TAGS.has(n.tagName) || n.hasAttribute("data-i18n-skip") || n.isContentEditable
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let n = walker.currentNode;
    while (n) {
      if (n.nodeType === Node.TEXT_NODE) translateTextNode(n);
      else if (n.nodeType === Node.ELEMENT_NODE) translateAttributes(n);
      n = walker.nextNode();
    }
  }

  function start() {
    if (lang !== "en") return;
    document.documentElement.lang = "en";
    if (HAS_CJK.test(document.title)) document.title = tr(document.title);
    translate(document.body || document.documentElement);
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "characterData") translate(r.target);
        else if (r.type === "attributes") {
          if (!skipped(r.target)) translateAttributes(r.target);
        } else for (const n of r.addedNodes) translate(n);
      }
      if (HAS_CJK.test(document.title)) document.title = tr(document.title);
    }).observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
  }

  // A small EN / 中文 switch. Pages call I18N.mountSwitch(container) where they want it;
  // otherwise it is added to the top bar of the editor and library pages automatically.
  function mountSwitch(container) {
    if (!container || container.querySelector(".lang-switch")) return;
    const sel = document.createElement("select");
    sel.className = "lang-switch";
    sel.setAttribute("aria-label", lang === "en" ? "Interface language" : "界面语言");
    sel.setAttribute("data-i18n-skip", "");
    sel.innerHTML = '<option value="en">English</option><option value="zh">中文</option>';
    sel.value = lang;
    sel.addEventListener("change", () => setLang(sel.value));
    container.prepend(sel);
  }

  function setLang(next) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    location.reload();
  }

  window.I18N = {
    lang,
    tr,
    translate,
    setLang,
    mountSwitch,
    missing,
    // Register keyed strings: I18N.add({ "host.title": { en: "AI host", zh: "AI 主持" } })
    add(table) {
      Object.assign(keyed, table);
    },
    // Keyed lookup with {name} placeholders: I18N.t("x", { n: 3 })
    t(key, vars) {
      const entry = keyed[key];
      let s = entry ? entry[lang] ?? entry.en : key;
      if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));
      return s;
    },
  };
  window.__i18nMissing = missing;

  const auto = () => {
    start();
    const bar = document.querySelector(".top-actions, .lv-actions, [data-lang-switch]");
    if (bar) mountSwitch(bar);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto);
  else auto();
})();
