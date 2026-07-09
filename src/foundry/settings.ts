import { isMobileDevice, fontScalePx, type FontScale } from "./mobile";

export const MODULE_ID = "pf2e-mobile-companion";

/** Register client settings at `init`. */
export function registerSettings(): void {
  (game as any).settings.register(MODULE_ID, "defaultTab", {
    name: "Default tab",
    scope: "client",
    config: false,
    type: String,
    default: "sheet",
  });
  (game as any).settings.register(MODULE_ID, "vibrate", {
    name: "Vibrate on your turn",
    scope: "client",
    config: false,
    type: Boolean,
    default: true,
  });
  (game as any).settings.register(MODULE_ID, "fontScale", {
    name: "Font size",
    scope: "client",
    config: false,
    type: String,
    default: "medium",
  });
}

export function getDefaultTab(): string {
  return ((game as any).settings.get(MODULE_ID, "defaultTab") as string) ?? "sheet";
}
export async function setDefaultTab(value: string): Promise<void> {
  await (game as any).settings.set(MODULE_ID, "defaultTab", value);
}

export function getVibrate(): boolean {
  return Boolean((game as any).settings.get(MODULE_ID, "vibrate") ?? true);
}
export async function setVibrate(value: boolean): Promise<void> {
  await (game as any).settings.set(MODULE_ID, "vibrate", value);
}

export function getFontScale(): FontScale {
  return ((game as any).settings.get(MODULE_ID, "fontScale") as FontScale) ?? "medium";
}
export async function setFontScale(value: FontScale): Promise<void> {
  await (game as any).settings.set(MODULE_ID, "fontScale", value);
}

/** Apply the font scale to the document root; the rem-based UI scales with it. */
export function applyFontScale(scale: FontScale): void {
  document.documentElement.style.fontSize = `${fontScalePx(scale)}px`;
}

/** True when the mobile UI should take over: a real phone or tablet (incl.
 *  modern iPadOS, which reports a desktop UA but exposes multi-touch). */
export function isMobileActive(): boolean {
  return isMobileDevice({
    ua: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  });
}

export function getNoCanvas(): boolean {
  return Boolean((game as any).settings.get("core", "noCanvas"));
}
export async function setNoCanvas(value: boolean): Promise<void> {
  await (game as any).settings.set("core", "noCanvas", value);
}

export type { FontScale } from "./mobile";
