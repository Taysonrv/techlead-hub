import type { BrowserWindow } from "electron";

/** Turn a Windows maximize into fullscreen, keeping the native restore bounds. */
export function enableMaximizeFullscreen(win: BrowserWindow) {
  let fromMaximize = false;
  let htmlFullscreen = false;

  // A presentation inside the page gets the first Escape.
  win.on("enter-html-full-screen", () => { htmlFullscreen = true; });
  win.on("leave-html-full-screen", () => { htmlFullscreen = false; });

  win.on("maximize", () => {
    if (fromMaximize) return;
    // Let Windows finish updating the window state before changing it again.
    setImmediate(() => {
      if (win.isDestroyed() || fromMaximize || htmlFullscreen || !win.isMaximized() ||
          win.isMinimized() || !win.isVisible() || win.isFullScreen()) return;
      fromMaximize = true;
      win.setFullScreen(true);
    });
  });

  win.webContents.on("before-input-event", (event, input) => {
    if (!fromMaximize || htmlFullscreen || input.type !== "keyDown" || input.key !== "Escape" ||
        input.control || input.alt || input.meta || input.shift || input.isComposing || !win.isFullScreen()) return;
    event.preventDefault();
    win.setFullScreen(false);
  });

  win.on("leave-full-screen", () => {
    if (!fromMaximize) return;
    // Restoring a maximized window can emit another maximize during this transition.
    setImmediate(() => {
      if (!win.isDestroyed() && !win.isFullScreen() && win.isMaximized()) win.unmaximize();
      fromMaximize = false;
    });
  });
}
