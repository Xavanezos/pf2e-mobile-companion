// The ONLY module that touches the live `canvas`. Drives the Foundry PIXI canvas
// for the Map tab: show/hide + pause/resume its render loop, view the active
// scene, fit it to the viewport. Every function no-ops safely when the canvas is
// disabled (lite mode / `noCanvas`), so React callers needn't guard.

const MAP_CLASS = "pf2e-mobile-map-active";

function liveCanvas(): any {
  return (globalThis as any).canvas ?? null;
}

/** True when Foundry's canvas is initialized and drawable (canvas mode). */
export function isCanvasReady(): boolean {
  return !!liveCanvas()?.ready;
}

/** Reveal `#board` and resume its render loop (Map tab entered). */
export function resumeCanvas(): void {
  const cv = liveCanvas();
  if (!cv?.ready) return;
  document.body.classList.add(MAP_CLASS);
  // `canvas.app.ticker` is PIXI's render loop. If a future Foundry renames it,
  // fall back to `cv.app?.start?.()` (confirm in the spike).
  cv.app?.ticker?.start?.();
}

/** Hide `#board` and stop its render loop (Map tab left). Safe to call anytime. */
export function pauseCanvas(): void {
  const cv = liveCanvas();
  document.body.classList.remove(MAP_CLASS);
  cv?.app?.ticker?.stop?.();
}

/** The scene this client is looking at: the canvas's viewed scene when ready,
 *  else the active scene. The viewed scene can differ from the active one — a GM
 *  "pull to scene" moves a player without activating — and every Map-tab consumer
 *  (render data, tap hit-tests, token moves) must follow the VIEWED scene or taps
 *  and drags silently mismatch the canvas. */
export function viewedScene(): any {
  const cv = liveCanvas();
  if (cv?.ready && cv.scene) return cv.scene;
  return (game as any)?.scenes?.active ?? null;
}

/** Ensure the canvas is viewing the scene this client belongs on: the user's own
 *  viewed scene when set (Foundry updates it on activation changes AND GM pulls),
 *  falling back to the active scene. Never forces `scenes.active` over a scene the
 *  user was pulled to — that would yank the player off their battle map every time
 *  the Map tab opened. No-op when already viewing it or the canvas is off. */
export async function ensureSceneViewed(): Promise<void> {
  const cv = liveCanvas();
  const g = game as any;
  const target = g?.scenes?.get?.(g?.user?.viewedScene) ?? g?.scenes?.active;
  if (!cv?.ready || !target) return;
  if (cv.scene?.id !== target.id) {
    try {
      await target.view();
    } catch (err) {
      console.error("[pf2e-mobile] scene view failed", err);
    }
  }
}

function viewport(): { w: number; h: number } {
  const g = globalThis as any;
  return { w: g.innerWidth ?? 0, h: g.innerHeight ?? 0 };
}

/** Center + zoom the canvas so the whole padded scene fits the window. */
export function fitActiveScene(): void {
  const cv = liveCanvas();
  const dims = cv?.dimensions;
  if (!cv?.ready || !dims) return;
  const { w, h } = viewport();
  const scale = Math.min(w / dims.width, h / dims.height);
  cv.pan?.({ x: dims.width / 2, y: dims.height / 2, scale });
}

/** Zoom for the token-focused home view: ~9 grid squares across the viewport's
 *  short side — close enough that tokens are comfortable tap targets, wide enough
 *  for the immediate tactical context. Clamped to a sane range for extreme
 *  viewport/grid combinations. */
export function focusScale(shortSidePx: number, gridSize: number): number {
  const CELLS_ACROSS = 9;
  const scale = shortSidePx / (Math.max(1, gridSize) * CELLS_ACROSS);
  return Math.min(2, Math.max(0.2, scale));
}

/** Home the view on the character's own token at a readable zoom; when they have
 *  no token on the viewed scene, fall back to fitting the whole scene. Fitting the
 *  padded scene on a phone renders tokens ~10px — unusable as a default. */
export function focusOwnToken(actorId: string | null): void {
  const cv = liveCanvas();
  if (!cv?.ready) return;
  const tok = actorId
    ? cv.tokens?.placeables?.find?.((t: any) => t?.actor?.id === actorId)
    : null;
  if (!tok) return fitActiveScene();
  const grid = cv.scene?.grid?.size ?? 100;
  const { w, h } = viewport();
  const scale = focusScale(Math.min(w, h), grid);
  cv.pan?.({ x: tok.center?.x ?? tok.x, y: tok.center?.y ?? tok.y, scale });
}

// Cosmetic layers hidden on the mobile map so it reads as a clean tactical board.
// The scene, grid, walls/doors, lighting, vision/fog, tokens, and measured templates
// stay; weather, drawings, journal notes, and ambient-sound pins go. (Dice So Nice
// is a separate body-level overlay, hidden via CSS.)
const COSMETIC_LAYERS = ["weather", "drawings", "notes", "sounds"] as const;

/** Hide the cosmetic layers on the live canvas. No-op when the canvas is off. */
export function hideCosmeticLayers(): void {
  const cv = liveCanvas();
  if (!cv?.ready) return;
  for (const name of COSMETIC_LAYERS) {
    const layer = cv[name];
    if (layer) layer.visible = false;
  }
}

let declutterInstalled = false;
/** Keep the cosmetic layers hidden for the session. A scene change redraws the canvas
 *  and resets layer visibility, so re-apply on every `canvasReady`. Idempotent; call
 *  once when the takeover mounts (safe in lite mode — `hideCosmeticLayers` no-ops). */
export function installCanvasDeclutter(): void {
  if (declutterInstalled) return;
  declutterInstalled = true;
  Hooks.on("canvasReady", () => hideCosmeticLayers());
  hideCosmeticLayers(); // the canvas may already be ready at install
}
