// Read-only Twitch chat connection for the AI co-host.
//
// Twitch chat is IRC over a WebSocket. Reading a public channel's chat needs no
// account: you log in anonymously as "justinfan" + a number. This module never sends
// chat messages, so the host can't post anything to Twitch.
// The parsing functions are pure so they can be unit-tested (tests/twitch.test.mjs).

export const TWITCH_URL = "wss://irc-ws.chat.twitch.tv:443";

// Parse one IRC line: "@tags :prefix COMMAND params :trailing"
export function parseIrc(line) {
  let rest = String(line || "").replace(/\r?\n$/, "");
  const msg = { tags: {}, prefix: null, command: null, params: [], trailing: null };
  if (rest.startsWith("@")) {
    const sp = rest.indexOf(" ");
    for (const pair of rest.slice(1, sp).split(";")) {
      const eq = pair.indexOf("=");
      const key = eq < 0 ? pair : pair.slice(0, eq);
      const value = eq < 0 ? "" : pair.slice(eq + 1);
      msg.tags[key] = value.replace(/\\s/g, " ").replace(/\\:/g, ";").replace(/\\\\/g, "\\");
    }
    rest = rest.slice(sp + 1);
  }
  if (rest.startsWith(":")) {
    const sp = rest.indexOf(" ");
    msg.prefix = rest.slice(1, sp);
    rest = rest.slice(sp + 1);
  }
  const t = rest.indexOf(" :");
  if (t >= 0) {
    msg.trailing = rest.slice(t + 2);
    rest = rest.slice(0, t);
  }
  const parts = rest.split(" ").filter(Boolean);
  msg.command = parts.shift() || null;
  msg.params = parts;
  return msg;
}

// Turn a parsed PRIVMSG into a chat message, or null for anything else.
export function chatMessage(msg) {
  if (msg.command !== "PRIVMSG" || msg.trailing == null) return null;
  const login = (msg.prefix || "").split("!")[0];
  const badges = msg.tags.badges || "";
  return {
    user: login,
    name: msg.tags["display-name"] || login,
    text: msg.trailing,
    channel: (msg.params[0] || "").replace(/^#/, ""),
    mod: msg.tags.mod === "1" || badges.includes("broadcaster/"),
    subscriber: msg.tags.subscriber === "1",
    id: msg.tags.id || null,
  };
}

// Decide whether the host should answer a chat message.
// Rules: must start with the trigger (e.g. "!ask"), have a question after it, and the
// same viewer must wait `userCooldownMs` between questions.
export function shouldAnswer(m, { trigger = "!ask", userCooldownMs = 60000, lastByUser = new Map(), now = Date.now() } = {}) {
  if (!m || !m.text) return { ok: false, reason: "empty" };
  const text = m.text.trim();
  const t = trigger.trim().toLowerCase();
  if (t && !text.toLowerCase().startsWith(t + " ")) return { ok: false, reason: "no-trigger" };
  const question = (t ? text.slice(t.length) : text).trim();
  if (question.length < 2) return { ok: false, reason: "too-short" };
  const last = lastByUser.get(m.user);
  if (last && now - last < userCooldownMs && !m.mod) return { ok: false, reason: "cooldown" };
  return { ok: true, question };
}

export function validChannel(name) {
  return /^[a-zA-Z0-9_]{3,25}$/.test(String(name || "").replace(/^#/, ""));
}

// Browser connection. onMessage receives chat messages; onStatus receives
// "connecting" | "connected" | "closed" | "error".
export class TwitchChat {
  constructor({ channel, onMessage, onStatus, WebSocketImpl = globalThis.WebSocket }) {
    if (!validChannel(channel)) throw Error("Invalid Twitch channel name");
    this.channel = channel.replace(/^#/, "").toLowerCase();
    this.onMessage = onMessage;
    this.onStatus = onStatus || (() => {});
    this.WebSocketImpl = WebSocketImpl;
    this.closed = false;
    this.retry = 0;
  }
  connect() {
    this.closed = false;
    this.onStatus("connecting");
    const ws = (this.ws = new this.WebSocketImpl(TWITCH_URL));
    ws.onopen = () => {
      ws.send("CAP REQ :twitch.tv/tags");
      ws.send("NICK justinfan" + Math.floor(10000 + Math.random() * 80000));
      ws.send("JOIN #" + this.channel);
    };
    ws.onmessage = (e) => {
      for (const line of String(e.data).split("\r\n")) {
        if (!line) continue;
        const msg = parseIrc(line);
        if (msg.command === "PING") ws.send("PONG :" + (msg.trailing || "tmi.twitch.tv"));
        else if (msg.command === "JOIN" || msg.command === "366") {
          this.retry = 0;
          this.onStatus("connected");
        } else {
          const chat = chatMessage(msg);
          if (chat) this.onMessage(chat);
        }
      }
    };
    ws.onerror = () => this.onStatus("error");
    ws.onclose = () => {
      if (this.closed) return this.onStatus("closed");
      // Reconnect with back-off if Twitch drops the connection.
      this.onStatus("connecting");
      const wait = Math.min(30000, 1000 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), wait);
    };
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    try {
      this.ws?.close();
    } catch {}
    this.onStatus("closed");
  }
}
