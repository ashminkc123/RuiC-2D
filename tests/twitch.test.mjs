// Tests for the read-only Twitch chat parser (public/twitch.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIrc, chatMessage, shouldAnswer, validChannel, TwitchChat } from "../public/twitch.js";

const line =
  "@badge-info=;badges=moderator/1;display-name=Sakura_Chan;id=abc-123;mod=1;subscriber=0 :sakura_chan!sakura_chan@sakura_chan.tmi.twitch.tv PRIVMSG #mychannel :!ask what anime should I watch?";

test("parses tags, prefix, command and message", () => {
  const m = parseIrc(line);
  assert.equal(m.command, "PRIVMSG");
  assert.equal(m.params[0], "#mychannel");
  assert.equal(m.tags["display-name"], "Sakura_Chan");
  assert.equal(m.trailing, "!ask what anime should I watch?");
});

test("turns PRIVMSG into a chat message", () => {
  const c = chatMessage(parseIrc(line));
  assert.deepEqual(
    { user: c.user, name: c.name, channel: c.channel, mod: c.mod },
    { user: "sakura_chan", name: "Sakura_Chan", channel: "mychannel", mod: true },
  );
  assert.equal(chatMessage(parseIrc("PING :tmi.twitch.tv")), null);
});

test("unescapes tag values", () => {
  const m = parseIrc("@display-name=A\\sB;x=1\\:2 :u!u@u PRIVMSG #c :hi");
  assert.equal(m.tags["display-name"], "A B");
  assert.equal(m.tags.x, "1;2");
});

test("only answers messages with the trigger and a question", () => {
  const msg = (text, extra = {}) => ({ user: "v", text, ...extra });
  assert.equal(shouldAnswer(msg("hello")).reason, "no-trigger");
  assert.equal(shouldAnswer(msg("!ask")).reason, "no-trigger");
  assert.equal(shouldAnswer(msg("!ask ?")).reason, "too-short");
  assert.deepEqual(shouldAnswer(msg("!ask how are you")), { ok: true, question: "how are you" });
  assert.equal(shouldAnswer(msg("!ASK how are you")).ok, true);
});

test("per-viewer cooldown, except for moderators", () => {
  const lastByUser = new Map([["v", 1000]]);
  assert.equal(shouldAnswer({ user: "v", text: "!ask again?" }, { lastByUser, now: 5000 }).reason, "cooldown");
  assert.equal(shouldAnswer({ user: "v", text: "!ask again?" }, { lastByUser, now: 70000 }).ok, true);
  assert.equal(shouldAnswer({ user: "v", text: "!ask again?", mod: true }, { lastByUser, now: 5000 }).ok, true);
});

test("validates channel names", () => {
  assert.ok(validChannel("my_channel"));
  assert.ok(!validChannel("bad name"));
  assert.ok(!validChannel("x"));
});

test("connects anonymously, answers PING and never sends chat", () => {
  const sent = [];
  class FakeSocket {
    constructor(url) {
      this.url = url;
      FakeSocket.last = this;
    }
    send(x) {
      sent.push(x);
    }
    close() {}
  }
  const got = [];
  const statuses = [];
  const chat = new TwitchChat({ channel: "MyChannel", onMessage: (m) => got.push(m), onStatus: (s) => statuses.push(s), WebSocketImpl: FakeSocket });
  chat.connect();
  FakeSocket.last.onopen();
  FakeSocket.last.onmessage({ data: ":tmi.twitch.tv 366 justinfan1 #mychannel :End of /NAMES list\r\nPING :tmi.twitch.tv\r\n" + line + "\r\n" });
  assert.ok(sent.some((s) => /^NICK justinfan\d+$/.test(s)));
  assert.ok(sent.includes("JOIN #mychannel"));
  assert.ok(sent.includes("PONG :tmi.twitch.tv"));
  assert.ok(!sent.some((s) => s.startsWith("PRIVMSG")), "never posts to chat");
  assert.equal(got.length, 1);
  assert.ok(statuses.includes("connected"));
  chat.close();
});
