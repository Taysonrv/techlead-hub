import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import type { BrowserWindow } from "electron";
import { enableWindowFullscreen } from "./fullscreen.js";

type Handler = (event: { senderFrame: object }, action: unknown) => boolean;

class TestWindow extends EventEmitter {
  handlers = new Map<string, Handler>();
  changes: boolean[] = [];
  webContents = Object.assign(new EventEmitter(), {
    mainFrame: {},
    ipc: { handle: (channel: string, handler: Handler) => this.handlers.set(channel, handler) },
    send: (channel: string, active: boolean) => {
      assert.equal(channel, "window:fullscreen-changed");
      this.changes.push(active);
    },
  });
  fullscreen = false;
  maximized = false;

  isFullScreen() { return this.fullscreen; }
  maximize() { this.maximized = true; this.emit("maximize"); }
  unmaximize() { this.maximized = false; this.emit("unmaximize"); }
  setFullScreen(value: boolean) {
    this.fullscreen = value;
    this.emit(value ? "enter-full-screen" : "leave-full-screen");
  }
  invoke(action: string, senderFrame = this.webContents.mainFrame) {
    return this.handlers.get("window:fullscreen")!({ senderFrame }, action);
  }
  key(key: string, overrides = {}) {
    let consumed = false;
    this.webContents.emit("before-input-event", { preventDefault: () => { consumed = true; } },
      { type: "keyDown", key, ...overrides });
    return consumed;
  }
}

function setup() {
  const win = new TestWindow();
  enableWindowFullscreen(win as unknown as BrowserWindow);
  return win;
}

test("Maximizar e Restaurar não ativam tela cheia nem capturam Esc", () => {
  const win = setup();
  assert.equal(win.listenerCount("maximize"), 0);
  win.maximize();
  assert.equal(win.invoke("get"), false);
  assert.equal(win.key("Escape"), false);
  win.unmaximize();
  assert.deepEqual(win.changes, []);
});

test("botão e Esc preservam o estado de maximização anterior", () => {
  for (const maximized of [true, false]) {
    const win = setup();
    if (maximized) win.maximize();
    assert.equal(win.invoke("toggle"), true);
    assert.equal(win.invoke("get"), true);
    assert.equal(win.key("Escape"), true);
    assert.equal(win.maximized, maximized);
    assert.equal(win.key("Escape"), false);
    assert.equal(win.invoke("toggle"), true);
    assert.equal(win.invoke("toggle"), false);
    assert.deepEqual(win.changes, [true, false, true, false]);
  }
});

test("F11 alterna uma vez e respeita modificadores e repetição", () => {
  const win = setup();
  assert.equal(win.key("F11", { control: true }), false);
  assert.equal(win.key("F11"), true);
  assert.equal(win.key("F11", { isAutoRepeat: true }), true);
  assert.equal(win.key("F11", { type: "keyUp" }), false);
  assert.equal(win.key("Escape", { shift: true }), false);
  assert.equal(win.key("F11"), true);
  assert.deepEqual(win.changes, [true, false]);
});

test("a apresentação da página recebe o primeiro Esc", () => {
  const win = setup();
  win.invoke("toggle");
  win.emit("enter-html-full-screen");
  assert.equal(win.key("Escape"), false);
  assert.equal(win.fullscreen, true);
  win.emit("leave-html-full-screen");
  assert.equal(win.key("Escape"), true);
  assert.equal(win.fullscreen, false);
});

test("somente o quadro principal pode solicitar a alternância", () => {
  const win = setup();
  win.invoke("toggle", {});
  win.invoke("unknown");
  assert.deepEqual(win.changes, []);
});
