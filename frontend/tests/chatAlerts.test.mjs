import assert from "node:assert/strict";
import test from "node:test";
import { chatAlertPath, chatInbox, mergeChatInbox } from "../src/utils/chatAlerts.ts";
import { selectPopupCandidates } from "../src/utils/notificationPopup.ts";
import { observeChatRead } from "../src/components/chat/observeChatRead.ts";

const now = Date.parse("2026-12-16T15:00:00Z");
const createdAt = new Date(now - 1000).toISOString();
const direct = {
  id: 12, type: "DIRECT", name: "Eu", unread: 1,
  messages: [{ id: 31, createdAt, author: { id: 8, name: "Colega" }, content: "privado" }],
};
const team = { id: 13, type: "TEAM", name: "Suporte", unread: 2, latestUnreadId: 33, latestUnreadAt: createdAt };

test("primeira consulta inclui conversa nova e grupo, sem divulgar o conteúdo", () => {
  const { alerts, total } = chatInbox([direct, team], 7);
  assert.equal(total, 3);
  assert.deepEqual(alerts.map(item => item.title), ["Colega", "Suporte"]);
  assert.equal(JSON.stringify(alerts).includes("privado"), false);
  assert.equal(selectPopupCandidates(alerts, new Set(), now, 2).length, 2);
  assert.equal(chatInbox([{ ...direct, unread: 0 }, team], 7).total, 2);
});

test("resposta própria e nova consulta não repetem alertas, outra mensagem gera nova chave", () => {
  const self = { ...direct, messages: [{ id: 35, createdAt, author: { id: 7, name: "Eu" } }] };
  const shown = new Set(chatInbox([direct], 7).alerts.map(item => item.key));
  const reply = { ...self, latestUnreadId: 31, latestUnreadAt: createdAt };
  assert.deepEqual(chatInbox([self], 7).alerts, []);
  assert.deepEqual(selectPopupCandidates(chatInbox([reply], 7).alerts, shown, now, 2), []);
  assert.equal(selectPopupCandidates(chatInbox([{ ...reply, latestUnreadId: 36 }], 7).alerts, shown, now, 2).length, 1);
});

test("leitura retira só a conversa lida, preserva histórico de menção e alertas do sistema", () => {
  const mention = { kind: "CHAT_MENTION", path: "/chat?channel=12", occurredAt: createdAt };
  const system = { kind: "TEAM_ACTION", path: "/tasks", occurredAt: createdAt };
  const rows = [mention, system];
  const result = mergeChatInbox(rows, chatInbox([direct, team], 7));
  assert.equal(result.filter(item => item.path === mention.path).length, 1);
  assert.ok(result.includes(system));
  const after = mergeChatInbox(rows, chatInbox([team], 7));
  assert.ok(after.includes(mention));
  assert.deepEqual(after.filter(item => item.kind === "CHAT_MESSAGE").map(item => item.path), ["/chat?channel=13"]);
});

test("conversa silenciada mantém contador e pendências antigas não repetem pop-up", () => {
  const inbox = chatInbox([{ ...team, mutedAt: createdAt }, { ...direct, latestUnreadAt: new Date(now - 600000).toISOString() }], 7);
  assert.equal(inbox.total, 3);
  assert.equal(inbox.alerts.length, 1);
  assert.deepEqual(selectPopupCandidates(inbox.alerts, new Set(), now, 2), []);
});

test("clique nativo abre somente a conversa da conta correspondente", () => {
  const { key } = chatInbox([direct], 7).alerts[0];
  assert.equal(chatAlertPath(key, 7), "/chat?channel=12");
  assert.equal(chatAlertPath(key, 8), null);
  assert.equal(chatAlertPath("chat-message:7:/admin:31", 7), null);
  assert.equal(chatAlertPath("chat-message:7:12:31?redirect=1", 7), null);
});

test("minimizar, perder foco ou rolar para cima não confirma a leitura", t => {
  let focus = false, intersect, receipts = 0;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: "hidden", hasFocus: () => focus });
  globalThis.window = Object.assign(new EventTarget(), { clearTimeout });
  globalThis.IntersectionObserver = class {
    constructor(callback) { intersect = visible => callback([{ isIntersecting: visible }]); }
    observe() {}
    disconnect() {}
  };
  t.after(() => { delete globalThis.document; delete globalThis.window; delete globalThis.IntersectionObserver; });
  const stop = observeChatRead({}, async () => { receipts++; });
  intersect(true);
  document.visibilityState = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  intersect(false);
  focus = true;
  window.dispatchEvent(new Event("focus"));
  assert.equal(receipts, 0);
  intersect(true);
  window.dispatchEvent(new Event("focus"));
  assert.equal(receipts, 1);
  stop();
  intersect(true);
  assert.equal(receipts, 1);
});
