/** Interactive driver for PF2e's roll dialogs (`CheckModifiersDialog`, `DamageModifierDialog`).
 *  A roll is started with its dialog forced open; the render hook hides the dialog and hands it
 *  to the app as a session, so the mobile sheet lists exactly what PF2e's dialog would — the
 *  final, contextual modifiers (target, MAP, roll options), not the sheet's static ones — and
 *  edits that dialog in place before rolling or cancelling. Nothing is shown from PF2e itself.
 *
 *  Unlike `checkDialog.ts`'s queue (options chosen up front, applied blind), the dialog stays
 *  open while the user decides, and the roll promise stays pending until `roll()`/`cancel()`. */

import type { CheckOptions } from "./checkDialog";
import type { CheckRowView } from "./rolls";

export type DialogKind = "check" | "damage";

interface HideableElement { hide?: () => void; }
interface DialogLike { element?: HideableElement; close?: (opts?: Record<string, unknown>) => unknown; }

interface Waiter { kind: DialogKind; take: (app: DialogLike) => void; }
// FIFO: overlapping rolls (a quick double tap) get their dialogs in the order they started.
const waiting: Waiter[] = [];
const captured = new Set<DialogLike>();

function dropWaiter(w: Waiter): void {
  const i = waiting.indexOf(w);
  if (i >= 0) waiting.splice(i, 1);
}

/** Render-hook handler for both dialog kinds. Captures the dialog a `captureDialog` call is
 *  waiting for, and keeps already-captured dialogs hidden across PF2e's re-renders. Returns
 *  whether it took the dialog (anything else — desktop, other rolls — is left untouched). */
export function onRenderDialog(kind: DialogKind, app: DialogLike): boolean {
  if (captured.has(app)) {
    app.element?.hide?.();
    return true;
  }
  const w = waiting.find((x) => x.kind === kind);
  if (!w) return false;
  dropWaiter(w);
  app.element?.hide?.();
  captured.add(app);
  w.take(app);
  return true;
}

/** Run `start` (a PF2e roll call with its dialog forced open) and resolve with the dialog it
 *  renders, or null if the roll ends or fails without one (e.g. no ammunition). The roll keeps
 *  running in the background until the returned dialog is resolved or closed. */
export function captureDialog(kind: DialogKind, start: () => Promise<unknown>): Promise<any | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (app: DialogLike | null) => {
      if (settled) return;
      settled = true;
      resolve(app);
    };
    const w: Waiter = { kind, take: done };
    waiting.push(w);
    let run: Promise<unknown>;
    try {
      run = start();
    } catch (err) {
      run = Promise.reject(err);
    }
    run.then(
      () => {
        dropWaiter(w);
        done(null);
      },
      (err) => {
        dropWaiter(w);
        console.error("[pf2e-mobile] roll failed", err);
        (ui as any)?.notifications?.error?.("Roll failed — see console.");
        done(null);
      },
    );
  });
}

function release(app: DialogLike): void {
  captured.delete(app);
  try {
    void app.close?.();
  } catch (err) {
    console.error("[pf2e-mobile] closing roll dialog failed", err);
  }
}

let hooksInstalled = false;
/** Register the capture handlers once, at startup. Inert unless a session is being opened. */
export function installDialogSessionHooks(): void {
  if (hooksInstalled) return;
  hooksInstalled = true;
  const hooks = Hooks as unknown as { on?: (n: string, fn: (app: DialogLike) => void) => void };
  hooks.on?.("renderCheckModifiersDialog", (app) => void onRenderDialog("check", app));
  hooks.on?.("renderDamageModifierDialog", (app) => void onRenderDialog("damage", app));
}

/* ------------------------------------------------------------------------------------------ */

interface CheckModifierLike {
  slug?: string; label?: string; modifier?: number; enabled?: boolean; ignored?: boolean; hideIfDisabled?: boolean;
}
interface CheckDialogApp extends DialogLike {
  check: {
    modifiers: CheckModifierLike[];
    totalModifier?: number;
    calculateTotal(): void;
    push(modifier: unknown): number;
    delete(modifier: unknown): boolean;
  };
  context?: { rollTwice?: "keep-higher" | "keep-lower" | false };
  resolve?: (value: boolean) => void;
  isResolved?: boolean;
}

/** A captured attack/check dialog. `rows` is fixed at capture (the sheet seeds its checkboxes
 *  from it); `total(opts)` re-applies the options from that captured state every call, so the
 *  sheet can recompute on each render without changes piling up. */
export class CheckSession {
  readonly rows: CheckRowView[];
  private readonly baseIgnored: Map<CheckModifierLike, boolean>;
  private added: unknown[] = [];
  private finished = false;

  constructor(private readonly app: CheckDialogApp) {
    const mods = app.check.modifiers;
    this.baseIgnored = new Map(mods.map((m) => [m, !!m.ignored]));
    this.rows = mods
      .filter((m) => m.enabled || !m.hideIfDisabled)
      .map((m) => ({ slug: m.slug ?? "", label: m.label ?? "", value: m.modifier ?? 0, enabled: !!m.enabled }));
  }

  total(opts: CheckOptions): number {
    this.apply(opts);
    return this.app.check.totalModifier ?? 0;
  }

  roll(opts: CheckOptions): void {
    if (this.finished) return;
    this.apply(opts);
    if (opts.rollTwice !== undefined && this.app.context) this.app.context.rollTwice = opts.rollTwice ?? false;
    // Same order as the dialog's own submit handler.
    this.app.resolve?.(true);
    this.app.isResolved = true;
    this.finish();
  }

  /** Close without rolling — PF2e's `close()` resolves the pending roll as cancelled. */
  cancel(): void {
    if (this.finished) return;
    this.finish();
  }

  private finish(): void {
    this.finished = true;
    release(this.app);
  }

  // Mirrors the dialog's handlers: a checkbox sets `ignored`, "add" pushes a Modifier, and
  // both recalculate without roll options (so predicates aren't re-tested).
  private apply(opts: CheckOptions): void {
    const check = this.app.check;
    for (const m of this.added) check.delete(m);
    this.added = [];
    const off = new Set(opts.disabledSlugs ?? []);
    const on = new Set(opts.enabledSlugs ?? []);
    for (const [m, ignored] of this.baseIgnored) {
      const slug = m.slug ?? "";
      m.ignored = off.has(slug) ? true : on.has(slug) ? false : ignored;
    }
    const Modifier = (game as any)?.pf2e?.Modifier as (new (args: Record<string, unknown>) => unknown) | undefined;
    if (Modifier) {
      (opts.custom ?? []).forEach((c, i) => {
        // Unique slugs: StatisticModifier#push drops a modifier whose slug is already present.
        const mod = new Modifier({ slug: `mobile-custom-${i}`, label: c.label, modifier: c.value, type: c.type });
        check.push(mod);
        this.added.push(mod);
      });
    }
    check.calculateTotal();
  }
}

/* ------------------------------------------------------------------------------------------ */

interface DamageRowData {
  idx: number; label?: string; enabled?: boolean; hideIfDisabled?: boolean; typeLabel?: string | null;
  modifier?: number; diceLabel?: string;
}
interface DamageDialogData {
  isCritical?: boolean; formula?: string; baseFormula?: string;
  modifiers?: DamageRowData[]; dice?: DamageRowData[]; overrides?: DamageRowData[];
}
interface QueryRoot {
  querySelector(selector: string): any;
  querySelectorAll(selector: string): ArrayLike<{ value: string; textContent: string | null }>;
}
interface DamageDialogApp extends DialogLike {
  element?: HideableElement & { 0?: QueryRoot };
  getData(): Promise<DamageDialogData>;
  isRolled?: boolean;
  baseDamageType?: string;
}

export interface DamageRowView {
  kind: "modifier" | "dice"; index: number; label: string; value: string; detail: string | null; enabled: boolean;
}
export interface DamageSessionView {
  critical: boolean; formula: string; base: string; dice: DamageRowView[]; modifiers: DamageRowView[];
}
export interface DamageChoice { value: string; label: string; }
export interface DamageModifierInput { label: string; value: number; type: string; damageType: string; category: string; }
export interface DamageDiceInput { label: string; count: number; faces: string; damageType: string; category: string; }

const sign = (n: number) => `${n >= 0 ? "+" : ""}${n}`;
const visible = (r: DamageRowData) => !!r.enabled || !r.hideIfDisabled;

/** Readable text for PF2e's rendered damage formula: each instance is
 *  `<span class="<type> damage instance color">dice <i …></i></span>`, joined by " + ". */
export function damageFormulaText(html: string): string {
  const strip = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  const opens = [...html.matchAll(/<span class="([^"]*\binstance\b[^"]*)"[^>]*>/g)];
  if (opens.length === 0) return strip(html);
  return opens
    .map((m, i) => {
      const start = (m.index ?? 0) + m[0].length;
      const end = opens[i + 1]?.index ?? html.length;
      const text = strip(html.slice(start, end)).replace(/\s*\+$/, "");
      const types = m[1].split(/\s+/).filter((c) => c && !["damage", "instance", "color"].includes(c));
      return [text, ...types].join(" ");
    })
    .join(" + ");
}

/** A captured damage dialog. Edits go through the dialog's own controls (its checkboxes and
 *  add-modifier / add-dice rows) so PF2e's stacking rules, validation and dice classes apply —
 *  those live in private methods and unexported classes. The handlers update the formula data
 *  synchronously, so `view()` is current right after an edit, before PF2e's re-render lands. */
export class DamageSession {
  private finished = false;

  constructor(private readonly app: DamageDialogApp) {}

  async view(): Promise<DamageSessionView> {
    const data = await this.app.getData();
    const dice = [...(data.overrides ?? []), ...(data.dice ?? [])].filter(visible).map((d) => ({
      kind: "dice" as const, index: d.idx, label: d.label ?? "", value: d.diceLabel ?? "", detail: d.typeLabel ?? null, enabled: !!d.enabled,
    }));
    const modifiers = (data.modifiers ?? []).filter(visible).map((m) => ({
      kind: "modifier" as const, index: m.idx, label: m.label ?? "", value: sign(m.modifier ?? 0), detail: m.typeLabel ?? null, enabled: !!m.enabled,
    }));
    return {
      critical: !!data.isCritical,
      formula: damageFormulaText(data.formula ?? ""),
      base: damageFormulaText(data.baseFormula ?? ""),
      dice,
      modifiers,
    };
  }

  choices(): { damageTypes: DamageChoice[]; categories: DamageChoice[]; defaultDamageType: string } {
    const read = (selector: string) =>
      Array.from(this.root()?.querySelectorAll(selector) ?? []).map((o) => ({ value: o.value, label: (o.textContent ?? "").trim() }));
    const damageTypes = read("select.add-modifier-damage-type option");
    return {
      damageTypes,
      categories: read("select.add-modifier-category option"),
      defaultDamageType: this.app.baseDamageType ?? damageTypes[0]?.value ?? "",
    };
  }

  setEnabled(row: DamageRowView, on: boolean): void {
    const attr = row.kind === "dice" ? "data-dice-index" : "data-modifier-index";
    const box = this.root()?.querySelector(`input[${attr}="${row.index}"]`);
    if (!box) return;
    // The handler reads `checked` after the click flips it.
    box.checked = !on;
    box.click();
  }

  addModifier(input: DamageModifierInput): void {
    this.fill(".add-modifier-panel", {
      ".add-modifier-name": input.label,
      ".add-modifier-value": String(input.value),
      ".add-modifier-type": input.type,
      ".add-modifier-category": input.category,
      ".add-modifier-damage-type": input.damageType,
    });
    this.root()?.querySelector(".add-modifier-panel button.add-modifier")?.click();
  }

  addDice(input: DamageDiceInput): void {
    this.fill(".add-dice-panel", {
      ".add-dice-name": input.label,
      ".add-dice-count": String(input.count),
      ".add-dice-faces": input.faces,
      ".add-dice-category": input.category,
      // The dialog blanks the type for precision dice.
      ".add-dice-type": input.category === "precision" ? "" : input.damageType,
    });
    this.root()?.querySelector(".add-dice-panel button.add-dice")?.click();
  }

  roll(): void {
    if (this.finished) return;
    this.app.isRolled = true; // PF2e's close() resolves the roll with this flag
    this.finish();
  }

  cancel(): void {
    if (this.finished) return;
    this.finish();
  }

  private finish(): void {
    this.finished = true;
    release(this.app);
  }

  private root(): QueryRoot | undefined {
    return this.app.element?.[0];
  }

  private fill(panel: string, fields: Record<string, string>): void {
    const root = this.root();
    if (!root) return;
    for (const [selector, value] of Object.entries(fields)) {
      const el = root.querySelector(`${panel} ${selector}`);
      if (el) el.value = value;
    }
  }
}
