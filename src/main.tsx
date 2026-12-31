// GitHub Pages entry point.
//
// Ported from the Muse space's client/src/main.tsx. The only changes are
// host adaptations: the Muse SDK QueryClientProvider and generated-space
// root wrapper are replaced by a plain #root mount (the app itself never
// called any server action — settings already persist in localStorage),
// and the PWA service worker is registered here. App.tsx, levelMath.ts
// and theme.css are the Muse v2026.12.31-4 code; see README.md.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("missing root element");
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// PWA service worker (GitHub-only platform addition): register, check for
// updates on load, and reload once when an updated worker takes control
// of a page that already had a controller — never on first install, and
// guarded by a namespaced session flag so it cannot loop. The worker
// itself deletes only orientation-lock-camera-* caches (see sw.js), so
// sibling apps on the shared dixonary-muse.github.io origin are safe.
if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    try {
      if (sessionStorage.getItem("orientation-lock-camera:sw-reloaded")) return;
      sessionStorage.setItem("orientation-lock-camera:sw-reloaded", "1");
    } catch {
      /* session storage unavailable; still reload once below */
    }
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((registration) => registration.update())
      .catch(() => {
        /* offline shell is best-effort; the app itself still runs */
      });
  });
}
