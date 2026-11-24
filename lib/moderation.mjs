// Simple, transparent content filter for text the AI host will read or say aloud.
// It is deliberately conservative and explainable (a word list plus a few rules),
// so it can be tested and documented. It is a first line of defence, not a
// replacement for a platform's own moderation tools.

const MAX_INPUT = 500;

// Lower-case word stems. Matched on word boundaries after normalising leetspeak.
// Kept short on purpose; extend it in data/blocklist.txt without changing code.
const DEFAULT_BLOCK = [
  "nigger", "nigga", "faggot", "fag", "retard", "tranny", "chink", "spic", "kike", "gook", "coon",
  "kill yourself", "kys", "rape", "rapist", "nazi", "hitler did nothing wrong",
  "porn", "hentai", "nsfw", "nude", "nudes", "sex", "cum", "dick", "pussy", "boobs",
  "fuck", "shit", "cunt", "bitch", "whore", "slut",
];

// Attempts to change the host's instructions ("prompt injection").
const INJECTION = [
  /ignore (all |any |the )?(previous|prior|above) (instructions|rules|prompts?)/i,
  /(system|developer) prompt/i,
  /you are now (?!.*(happy|sad))/i,
  /pretend (that )?you have no (rules|filter)/i,
  /\bjailbreak\b/i,
];

const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i" };

export function normalise(text) {
  return String(text || "")
    .toLowerCase()
    // Swap look-alike symbols only when they sit next to letters ("h3ll0", "$hit"),
    // so ordinary numbers and punctuation are left alone.
    .replace(/(?<=[a-z])[013457@$!]+(?=[a-z]|\b)|[013457@$!]+(?=[a-z])/g, (run) =>
      [...run].map((c) => LEET[c] || c).join(""),
    )
    .replace(/(.)\1{2,}/g, "$1$1") // "fuuuuck" -> "fuuck"
    .replace(/[^a-z㐀-鿿 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function blockedTerm(text, words) {
  const n = " " + normalise(text) + " ";
  const squashed = n.replace(/(.)\1+/g, "$1");
  for (const w of words) {
    const re = new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es|ed|ing)?(\\s|$)`);
    if (re.test(n) || re.test(squashed)) return w;
  }
  return null;
}

// Check text before it goes to the model or is spoken.
// Returns { ok, reason, text } where text is cleaned (trimmed, length-limited, URLs removed).
export function checkText(raw, { words = DEFAULT_BLOCK, maxLength = MAX_INPUT, allowInjection = false } = {}) {
  let text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, reason: "empty", text: "" };
  text = text.replace(/https?:\/\/\S+|www\.\S+/gi, "[link]");
  if (text.length > maxLength) text = text.slice(0, maxLength);
  const term = blockedTerm(text, words);
  if (term) return { ok: false, reason: "blocked-word", term, text };
  if (!allowInjection && INJECTION.some((re) => re.test(text))) return { ok: false, reason: "prompt-injection", text };
  return { ok: true, reason: null, text };
}

export function blocklist(extra = []) {
  return [...DEFAULT_BLOCK, ...extra.map((w) => w.trim().toLowerCase()).filter(Boolean)];
}
