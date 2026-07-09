import { getNoCanvas, setNoCanvas } from "./settings";
import { installPopupSurfacing } from "./surfacePopups";
import { installCanvasDeclutter } from "./canvas/lifecycle";

const MODULE_ID = "pf2e-mobile-companion";
const ROOT_ID = `${MODULE_ID}-root`;
const BODY_CLASS = "pf2e-mobile-active";
const RELOAD_SENTINEL = "pf2e-mc-canvas-reload";

export function isTakeoverActive(): boolean {
  return document.body.classList.contains(BODY_CLASS);
}

/**
 * Ensure `core.noCanvas` is off, then hide stock UI and mount the app. If it
 * had to be flipped, persist the new value and reload once (guarded against a
 * loop); `mountFn` then runs after the reload, on the next `ready`.
 */
export async function applyTakeover(
  mountFn: (container: HTMLElement) => void | Promise<void>,
): Promise<void> {
  // The mobile app requires the real canvas (vision, fog of war). Clients that used
  // the removed "lite" renderer still have core.noCanvas=true persisted — flip it
  // back once and reload (sentinel-guarded against a loop).
  if (getNoCanvas()) {
    if (sessionStorage.getItem(RELOAD_SENTINEL)) {
      console.error(`${MODULE_ID} | noCanvas did not settle; aborting reload to avoid a loop`);
      return;
    }
    sessionStorage.setItem(RELOAD_SENTINEL, "1");
    await setNoCanvas(false);
    location.reload();
    return;
  }
  sessionStorage.removeItem(RELOAD_SENTINEL);

  document.body.classList.add(BODY_CLASS);
  installPopupSurfacing();
  installCanvasDeclutter();

  document.getElementById(ROOT_ID)?.remove();
  const container = document.createElement("div");
  container.id = ROOT_ID;
  document.body.appendChild(container);
  await mountFn(container);
}
