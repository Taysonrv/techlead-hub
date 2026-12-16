import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setImmediate as nextTurn } from "node:timers/promises";
import test from "node:test";
import type { BrowserWindow } from "electron";
import { enableMaximizeFullscreen } from "./maximizeFullscreen.js";

class TestWindow extends EventEmitter {
  webContents = new EventEmitter();
  maximized = false;
  fullscreen = false;
  destroyed = false;
  visible = true;
  changes: boolean[] = [];

  isMaximized() { return this.maximized; }
  isFullScreen() { return this.fullscreen; }
  isDestroyed() { return this.destroyed; }
  isVisible() { return this.visible; }
  isMinimized() { return false; }
  maximize() { this.maximized = true; this.emit("maximize"); }
  unmaximize() { this.maximized = false; }

  setFullScreen(value: boolean) {
    this.changes.push(value);
    this.fullscreen = value;
    this.emit(value ? "enter-full-screen" : "leave-full-screen");
    if (!value && this.maximized) this.emit("maximize");
  }
}

function setup() {
  const win = new TestWindow();
  enableMaximizeFullscreen(win as unknown as BrowserWindow);
  const key = (overrides = {}) => {
    let consumed = false;
    win.webContents.emit("before-input-event", { preventDefault: () => { consumed = true; } },
      { type: "keyDown", key: "Escape", ...overrides });
    return consumed;
  };
  return { win, key };
}

test("Maximizar entra em tela cheia e Esc restaura a janela sem reentrar", async () => {
  const { win, key } = setup();
  assert.equal(key(), false);
  for (let i = 0; i < 2; i++) {
    win.maximize();
    await nextTurn();
    assert.equal(win.fullscreen, true);
    assert.equal(key({ type: "keyUp" }), false);
    assert.equal(key({ key: "Enter" }), false);
    assert.equal(key({ control: true }), false);
    assert.equal(key(), true);
    await nextTurn();
    assert.equal(win.maximized, false);
    assert.equal(win.fullscreen, false);
    assert.equal(key(), false);
  }
  assert.deepEqual(win.changes, [true, false, true, false]);
});

test("a apresentação da página recebe Esc antes da janela principal", async () => {
  const { win, key } = setup();
  win.maximize();
  await nextTurn();
  win.emit("enter-html-full-screen");
  assert.equal(key(), false);
  assert.equal(win.fullscreen, true);
  win.emit("leave-html-full-screen");
  assert.equal(key(), true);
  await nextTurn();
  assert.equal(win.fullscreen, false);
});

test("não força tela cheia após restaurar, ocultar ou fechar antes da transição", async () => {
  for (const change of ["restore", "hide", "destroy"]) {
    const { win } = setup();
    win.maximize();
    if (change === "restore") win.unmaximize();
    if (change === "hide") win.visible = false;
    if (change === "destroy") win.destroyed = true;
    await nextTurn();
    assert.deepEqual(win.changes, []);
  }
});

test("não interfere em tela cheia iniciada por outro recurso", async () => {
  const { win, key } = setup();
  win.setFullScreen(true);
  win.maximize();
  await nextTurn();
  assert.equal(key(), false);
  win.setFullScreen(false);
  win.unmaximize();
  await nextTurn();
  assert.deepEqual(win.changes, [true, false]);
});
