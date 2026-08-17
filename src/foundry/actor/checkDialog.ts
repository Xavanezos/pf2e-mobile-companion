/** Headless driver for PF2e's `CheckModifiersDialog` — the modifier-toggle dialog behind
 *  every check (strikes, skills, saves, perception, initiative…). PF2e itself only lets a
 *  user toggle modifiers, add a custom one, or pick fortune/misfortune through that dialog's
 *  own UI; there is no headless API. So instead of suppressing the dialog we let it render
 *  and drive it ourselves — a caller queues the desired `CheckOptions` and FORCES the dialog
 *  open (see `strikeActions.ts`'s `showDialogEvent`), and the `renderCheckModifiersDialog`
 *  hook below applies them to the real, post-clone check and resolves the dialog without
 *  showing any UI. This mechanism is proven live for strike attacks; this module generalizes
 *  it so skill/save/perception/initiative rolls can drive the same dialog. */

type Dict = Record<string, unknown>;

interface CheckModifierLike { slug?: string; ignored?: boolean; }
interface CheckLike {
  modifiers?: CheckModifierLike[];
  calculateTotal?: () => void;
  push?: (modifier: unknown) => number;
}
/** Mirrors PF2e's `CheckCheckContext["rollTwice"]`: fortune, misfortune, or none. */
type RollTwiceOption = "keep-higher" | "keep-lower" | false;
interface CheckDialogContextLike { rollTwice?: RollTwiceOption; }
interface CheckDialogLike {
  check?: CheckLike;
  context?: CheckDialogContextLike;
  resolve?: (value: boolean) => void;
  close?: (opts?: Dict) => unknown;
  isResolved?: boolean;
  element?: { hide?: () => void };
}

export interface CustomModifierInput { label: string; value: number; type: string; }
export interface CheckOptions {
  disabledSlugs?: string[];
  /** Slugs to un-ignore — the symmetric counterpart of `disabledSlugs`, for the
   *  listed-but-disabled modifiers PF2e ships unchecked (e.g. situational bonuses). */
  enabledSlugs?: string[];
  custom?: CustomModifierInput[];
  /** `null` means "no reroll" — mapped to PF2e's own `false` when applied to the dialog. */
  rollTwice?: "keep-higher" | "keep-lower" | null;
}

let pending: CheckOptions | null = null;

/** Queue the options the next forced-open check dialog should apply. One-shot: consumed
 *  by the very next `renderCheckModifiersDialog`, so callers should also clear it in a
 *  `finally` around the roll in case the dialog never renders (e.g. the roll throws first). */
export function queueCheckOptions(opts: CheckOptions): void {
  pending = opts;
}

export function clearQueuedCheckOptions(): void {
  pending = null;
}

/** Non-consuming peek at whether options are queued (for tests and telemetry). */
export function hasQueuedCheckOptions(): boolean {
  return pending !== null;
}

/** Core `.ignored` setter shared by the disable/enable wrappers below. No recalculation —
 *  callers that apply both a disabled and an enabled set (`onRenderCheckDialog`) call this
 *  twice and recompute once, instead of recomputing after each set. */
function setModifiersIgnored(check: CheckLike, slugs: Iterable<string>, ignored: boolean): void {
  const set = new Set(slugs);
  for (const m of check.modifiers ?? []) {
    if (set.has(m.slug ?? "")) m.ignored = ignored;
  }
}

/** Mirror PF2e's dialog: set `.ignored = true` on a check's matching modifiers (by slug)
 *  and recompute the total. Applied to the real post-clone check by the dialog hook. */
export function applyDisabledSlugsToCheck(check: CheckLike, disabledSlugs: Iterable<string>): void {
  setModifiersIgnored(check, disabledSlugs, true);
  check.calculateTotal?.();
}

/** Symmetric counterpart of `applyDisabledSlugsToCheck`: set `.ignored = false` on a
 *  check's matching, listed-but-disabled modifiers (by slug) and recompute. Applied to
 *  the real post-clone check by the dialog hook. */
export function applyEnabledSlugsToCheck(check: CheckLike, enabledSlugs: Iterable<string>): void {
  setModifiersIgnored(check, enabledSlugs, false);
  check.calculateTotal?.();
}

/** Mirror PF2e's "add modifier" control: build a `game.pf2e.Modifier` per queued custom
 *  input and push it onto the check, then recompute (the real `StatisticModifier#push`
 *  recalculates internally too — the explicit call here covers the headless case). */
function pushCustomModifiers(check: CheckLike, custom: CustomModifierInput[]): void {
  const ModifierCtor = (game as unknown as { pf2e?: { Modifier?: new (args: Dict) => unknown } })?.pf2e?.Modifier;
  if (!ModifierCtor) {
    console.warn("[pf2e-mobile] game.pf2e.Modifier unavailable; dropping queued custom modifiers");
    return;
  }
  for (const c of custom) {
    check.push?.(new ModifierCtor({ label: c.label, modifier: c.value, type: c.type }));
  }
  check.calculateTotal?.();
}

/** `renderCheckModifiersDialog` handler. If a caller queued `CheckOptions`, apply them to
 *  the (post-clone) check/context and resolve the dialog headlessly — no UI is shown.
 *  Inert (leaves the dialog untouched) for any other check and on desktop. */
export function onRenderCheckDialog(app: CheckDialogLike): void {
  const opts = pending;
  if (!opts) return;
  pending = null; // one-shot: consume the queue
  try {
    app.element?.hide?.(); // hide before close to avoid a flash
    if (app.check) {
      const hasDisabled = !!opts.disabledSlugs?.length;
      const hasEnabled = !!opts.enabledSlugs?.length;
      if (hasDisabled || hasEnabled) {
        if (hasDisabled) setModifiersIgnored(app.check, opts.disabledSlugs!, true);
        if (hasEnabled) setModifiersIgnored(app.check, opts.enabledSlugs!, false);
        app.check.calculateTotal?.(); // one recompute for both sets, not one per set
      }
      if (opts.custom?.length) pushCustomModifiers(app.check, opts.custom);
    }
    if (opts.rollTwice !== undefined) {
      if (app.context) app.context.rollTwice = opts.rollTwice ?? false;
      else console.warn("[pf2e-mobile] check dialog has no context; dropping queued rollTwice option");
    }
    app.isResolved = true;
    app.resolve?.(true);
    closeSoon(app);
  } catch (err) {
    console.error("[pf2e-mobile] check dialog drive failed", err);
    app.resolve?.(true); // never hang the roll
    closeSoon(app); // the dialog is already hidden — don't leak its element either
  }
}

/** Close now AND once more on the next tick. This hook fires mid-render, while the
 *  dialog is still in AppV1's RENDERING state — where `close()` is silently ignored,
 *  leaking one hidden dialog element into <body> per driven roll. The retry lands
 *  after the render settles; whichever attempt runs second is a no-op. */
function closeSoon(app: CheckDialogLike): void {
  const close = (): void => {
    try {
      void app.close?.();
    } catch {
      /* already closed */
    }
  };
  close();
  setTimeout(close, 0);
}

let dialogHookInstalled = false;
/** Register the dialog interceptor once. Inert unless a caller queues `CheckOptions`, so
 *  it is a no-op for every other check and entirely on desktop. Call at startup. */
export function installCheckDialogHook(): void {
  if (dialogHookInstalled) return;
  dialogHookInstalled = true;
  (Hooks as unknown as { on?: (n: string, fn: (app: CheckDialogLike) => void) => void })?.on?.(
    "renderCheckModifiersDialog",
    onRenderCheckDialog,
  );
}
