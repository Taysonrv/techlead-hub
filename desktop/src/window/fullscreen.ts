import type { BrowserWindow } from "electron";

/** Native fullscreen is independent of the normal maximize/restore controls. */
export function enableWindowFullscreen(win: BrowserWindow) {
  const contents = win.webContents;
  let htmlFullscreen = false;

  // Keep the first Escape available to presentations inside the page.
  win.on("enter-html-full-screen", () => { htmlFullscreen = true; });
  win.on("leave-html-full-screen", () => { htmlFullscreen = false; });
  win.on("enter-full-screen", () => contents.send("window:fullscreen-changed", true));
  win.on("leave-full-screen", () => contents.send("window:fullscreen-changed", false));

  const toggle = () => win.setFullScreen(!win.isFullScreen());
  contents.ipc.handle("window:fullscreen", (event, action: unknown) => {
    if (event.senderFrame !== contents.mainFrame) return false;
    if (action === "toggle" && !htmlFullscreen) toggle();
    return win.isFullScreen();
  });

  contents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || input.control || input.alt || input.meta ||
        input.shift || input.isComposing || htmlFullscreen) return;

    if (input.key === "F11") {
      // Suppress the Electron menu accelerator, including key repeats.
      event.preventDefault();
      if (!input.isAutoRepeat) toggle();
    } else if (input.key === "Escape" && win.isFullScreen()) {
      event.preventDefault();
      win.setFullScreen(false);
    }
  });
}
