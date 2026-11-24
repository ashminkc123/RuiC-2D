// Offline "demo" chat brain for the AI host.
// It follows simple rules instead of calling a language model, so the whole feature
// (chat -> emotion -> voice -> lip-sync) can be shown and tested without internet or
// an API key. It also returns facts to remember, so memory can be demonstrated.

import { personality } from "./personalities.mjs";

const pick = (list, seed) => list[Math.abs(seed) % list.length];
function seedOf(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

function rememberFrom(text) {
  const name = text.match(/\b(?:my name is|i'm called|call me)\s+([A-Z][a-zA-Z'-]{1,20})/i);
  if (name) return { fact: `The user's name is ${name[1][0].toUpperCase() + name[1].slice(1)}`, name: name[1] };
  const like = text.match(/\bi (?:really )?(?:like|love|enjoy)\s+([^.,!?]{2,40})/i);
  if (like) return { fact: `The user likes ${like[1].trim()}` };
  return null;
}

function knownName(memory) {
  for (const m of memory) {
    const hit = m.text.match(/user's name is (\S+)/i);
    if (hit) return hit[1];
  }
  return null;
}

export function demoReply({ message, personalityId = "idol", memory = [], candidates = null, language = "en" }) {
  const text = String(message || "").trim();
  const lower = text.toLowerCase();
  const seed = seedOf(text);
  const p = personality(personalityId);
  const remembered = rememberFrom(text);
  const name = remembered?.name || knownName(memory);
  const zh = language === "zh";
  const result = (reply, emotion) => ({ reply, emotion, remember: remembered?.fact || null });

  if (candidates?.length || (personalityId === "guide" && /anime|watch|recommend|show|番|推荐/.test(lower))) {
    const list = (candidates || []).slice(0, 3);
    if (!list.length) return result(zh ? "我暂时没找到合适的番，换个说法试试？" : "Hmm, I couldn't find a match. Could you describe it another way?", "sad");
    const parts = list.map((a) => `${a.title}${a.year ? ` (${a.year})` : ""}`);
    const genres = [...new Set(list.flatMap((a) => a.genres))].slice(0, 3).join(", ");
    return result(
      zh
        ? `我推荐 ${parts.join("、")}。它们都偏 ${genres} 风格，应该合你胃口！`
        : `You should try ${parts.slice(0, -1).join(", ")}${parts.length > 1 ? " or " : ""}${parts.at(-1)}. They're ${genres}, so I think you'll like them!`,
      "happy",
    );
  }
  if (/^(hi|hey|hello|yo|good (morning|afternoon|evening))\b|你好|嗨/.test(lower)) {
    const g = zh ? p.greeting.zh : p.greeting.en;
    return result(name ? (zh ? `${name}，` : `${name}! `) + g : g, personalityId === "cat" ? "neutral" : "happy");
  }
  if (remembered?.name)
    return result(
      zh ? `很高兴认识你，${remembered.name}！我会记住的。` : `Nice to meet you, ${remembered.name}! I'll remember that.`,
      "happy",
    );
  if (/what('s| is) your name|who are you|你是谁/.test(lower))
    return result(zh ? `我是你的 ${p.name.zh}！` : `I'm your ${p.name.en.toLowerCase()} host!`, "playful");
  if (/\b(sad|tired|stressed|exhausted|bad day)\b|难过|好累/.test(lower))
    return result(
      zh ? "辛苦啦。先深呼吸一下，休息一会儿也没关系的。" : "Aw, that sounds rough. Take a deep breath, it's okay to rest for a bit.",
      "sad",
    );
  if (/\b(wow|amazing|really\?|no way)\b|真的吗|哇/.test(lower))
    return result(zh ? "对吧！我也吓了一跳！" : "Right?! I was surprised too!", "surprised");
  if (/\b(thanks|thank you|ty)\b|谢谢/.test(lower))
    return result(zh ? "不客气！随时找我。" : "You're welcome! Anytime.", "shy");
  if (/\b(bye|goodnight|good night|see you)\b|再见|晚安/.test(lower))
    return result(zh ? "拜拜，下次见！" : "Bye bye! See you next time!", "sleepy");
  if (remembered) return result(zh ? "记住啦！" : "Ooh, noted! I'll remember that.", "happy");

  const byPersona = {
    idol: zh
      ? ["好有意思！再多跟我说说吧！", "哇，听起来超棒的！", "我懂我懂！然后呢？"]
      : ["Ooh, that's so interesting! Tell me more!", "Wow, that sounds amazing!", "I totally get it! And then what happened?"],
    cat: zh
      ? ["嗯哼。行吧，我勉强听听。", "就这？……好吧，有点意思。", "我本来在睡觉的。继续说。"]
      : ["Mm-hm. Fascinating. Truly.", "Is that all? ...Fine, it's a little interesting.", "I was napping, you know. Go on."],
    guide: zh
      ? ["想看什么类型的番？比如治愈、搞笑或者热血。", "告诉我你喜欢的一部番，我帮你找类似的。"]
      : ["What kind of anime are you in the mood for? Cosy, funny, or action-packed?", "Tell me a show you loved and I'll find something similar."],
    tutor: zh
      ? ["好问题！我们一步一步来，你觉得第一步是什么？", "可以举个例子吗？这样我能讲得更清楚。"]
      : ["Good question! Let's take it step by step. What do you think the first step is?", "Can you give me an example? Then I can explain it more clearly."],
    custom: zh ? ["有意思！再说说？"] : ["Interesting! Tell me more?"],
  };
  const emotions = { idol: "happy", cat: "neutral", guide: "happy", tutor: "neutral", custom: "neutral" };
  return result(pick(byPersona[personalityId] || byPersona.custom, seed), emotions[personalityId] || "neutral");
}
