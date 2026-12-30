import { EventEmitter } from "node:events";
import assert from "node:assert/strict";
import test from "node:test";
import { deliverNotice, hubIsActive } from "./notification-delivery.js";

class FakeNotice extends EventEmitter {
  calls = 0;
  show() { this.calls++; }
  close() { this.emit("close"); }
}

test("a janela só recebe avisos internos quando está visível, ativa e restaurada", () => {
  for (const visible of [true, false]) for (const focused of [true, false]) for (const minimized of [true, false]) {
    const win = { isVisible: () => visible, isFocused: () => focused, isMinimized: () => minimized };
    assert.equal(hubIsActive(win), visible && focused && !minimized);
  }
});

test("aguarda confirmação do sistema e compartilha uma entrega por chave", async () => {
  const notice = new FakeNotice();
  const result = deliverNotice("a", () => notice);
  assert.equal(result, deliverNotice("a", () => notice));
  assert.equal(notice.calls, 1);
  assert.equal(await Promise.race([result, Promise.resolve("pending")]), "pending");
  notice.emit("show");
  assert.equal(await result, true);
  notice.close();
});

test("falha, fechamento precoce ou ausência de resposta liberam a chave", async () => {
  for (const signal of ["failed", "close", "timeout", "click"]) {
    const notice = new FakeNotice();
    const result = deliverNotice("b", () => notice, 10);
    if (signal !== "timeout") notice.emit(signal);
    assert.equal(await result, signal === "click");
    notice.close();
  }
  assert.equal(await deliverNotice("b", () => { throw Error("OS"); }), false);
});
