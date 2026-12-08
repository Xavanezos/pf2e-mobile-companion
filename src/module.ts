import {
  registerSettings, isMobileActive, getDefaultTab, getFontScale, applyFontScale,
} from "./foundry/settings";
import { applyTakeover } from "./foundry/takeover";
import { installCheckDialogHook } from "./foundry/actor/checkDialog";
import { installDialogSessionHooks } from "./foundry/actor/dialogSession";

const MODULE_ID = "pf2e-mobile-companion";

// Hooks are registered synchronously at module-eval time so they exist before
// Foundry fires `init`.
Hooks.once("init", () => {
  console.log(`${MODULE_ID} | init`);
  registerSettings();
});

Hooks.once("ready", async () => {
  if (!isMobileActive()) {
    console.log(`${MODULE_ID} | desktop mode — leaving Foundry UI intact`);
    return;
  }
  console.log(`${MODULE_ID} | mobile mode — taking over`);
  installCheckDialogHook();
  installDialogSessionHooks();
  await installReactRefreshPreamble();
  await applyTakeover(mountApp);
});

/** Lazily import React + the app (kept out of static imports so the dev Fast
 *  Refresh preamble is installed first). */
async function mountApp(container: HTMLElement): Promise<void> {
  const { createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { App } = await import("./app/App");
  const { useAppStore, coerceTabId } = await import("./app/store");

  useAppStore.getState().setActiveTab(coerceTabId(getDefaultTab()));
  applyFontScale(getFontScale());

  createRoot(container).render(createElement(App));
}

/**
 * Vite injects @vitejs/plugin-react's Fast Refresh preamble into index.html;
 * Foundry serves its own HTML, so we install it ourselves before any React
 * module loads. Dev-only — stripped from production builds.
 */
async function installReactRefreshPreamble(): Promise<void> {
  if (!import.meta.env.DEV) return;
  const win = window as unknown as Record<string, unknown>;
  if (win.__vite_plugin_react_preamble_installed__) return;

  const mod = await import(/* @vite-ignore */ `${import.meta.env.BASE_URL}@react-refresh`);
  const RefreshRuntime = mod.default ?? mod;
  RefreshRuntime.injectIntoGlobalHook(window);
  win.$RefreshReg$ = () => {};
  win.$RefreshSig$ = () => (type: unknown) => type;
  win.__vite_plugin_react_preamble_installed__ = true;
}
