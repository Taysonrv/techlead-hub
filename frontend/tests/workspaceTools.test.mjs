import assert from "node:assert/strict";
import test from "node:test";
import { inQueue, deadlineLabel, variation, recents, remember } from "../src/utils/workspaceTools.ts";
import { portfolioFromUrl, portfolioPath } from "../src/utils/portfolio.ts";
import { chatInbox, mergeChatInbox } from "../src/utils/chatAlerts.ts";

const now = Date.parse("2026-12-17T12:00Z");
const ticket = { isWithSimer: true, baseStatus: "Stopped", urgency: "Crítica", dueDate: "2026-12-18T12:00Z" };
test("filas mantêm escopo e limites mesmo com datas de abertura antigas", () => {
  for (const queue of ["abertos", "criticos", "prazo", "parados"]) {
    assert.ok(inQueue(ticket, queue, now));
    assert.equal(inQueue({ ...ticket, isWithSimer: false }, queue, now), false);
    for (const baseStatus of ["Closed", "Canceled", "Resolved", null]) {
      assert.equal(inQueue({ ...ticket, baseStatus }, queue, now), false);
    }
  }
  assert.equal(inQueue({ ...ticket, baseStatus: "InAttendance" }, "parados", now), false);
  assert.equal(inQueue({ ...ticket, dueDate: "2026-12-18T12:00:01Z" }, "prazo", now), false);
  assert.equal(inQueue({ ...ticket, slaPaused: true }, "prazo", now), false);
  assert.equal(inQueue({ ...ticket, slaSolutionDueDate: "2026-12-19T12:00Z" }, "prazo", now), false);
  assert.equal(inQueue({ ...ticket, dueDate: null }, "prazo", now), false);
  assert.ok(inQueue({ ...ticket, dueDate: "2025-01-01" }, "prazo", now));
});
test("prazo corrido e comparação não inventam valores sem base", () => {
  assert.equal(deadlineLabel(null, now), "");
  assert.equal(deadlineLabel("2026-12-17T12:00Z", now), "Vence agora");
  assert.equal(deadlineLabel(ticket.dueDate, now), "Em 1d 0h");
  assert.equal(deadlineLabel("2026-12-17T09:41Z", now), "Há 2h 19min");
  assert.equal(variation(1, 0), "sem base anterior");
  assert.equal(variation(0, 0), "sem movimento");
  assert.equal(variation(3, 2), "+50%");
});
test("carteira acompanha a fila e o link direto sem substituir os parâmetros", () => {
  for (const portfolio of ["production", "implementation", "all"]) {
    const url = new URL(portfolioPath("/operacao/tickets?fila=criticos&movidesk=123", portfolio), "https://hub.invalid");
    assert.equal(portfolioFromUrl(url.searchParams.get("carteira")), portfolio);
    assert.equal(url.searchParams.get("fila"), "criticos");
    assert.equal(url.searchParams.get("movidesk"), "123");
  }
});
test("recentes não se misturam entre contas nem aceitam endereço externo", t => {
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v),
  } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, "sessionStorage", previous); else delete globalThis.sessionStorage; });
  remember(1, "antigo", "/clientes?cliente=A");
  remember(1, "novo", "/clientes?cliente=A");
  remember(1, "externo", "https://invalid.example");
  assert.deepEqual(recents(1), [{ label: "novo", path: "/clientes?cliente=A" }]);
  assert.deepEqual(recents(2), []);
});
test("silenciar preserva contagem e omite alertas e menções da conversa", () => {
  const inbox = chatInbox([{ id: 8, name: "Grupo", type: "TEAM", mutedAt: "2026-12-17", unread: 3 }], 7);
  assert.equal(inbox.total, 3);
  assert.deepEqual(mergeChatInbox([{kind: "CHAT_MENTION", path: "/chat?channel=8", occurredAt: ""}], inbox), []);
});
