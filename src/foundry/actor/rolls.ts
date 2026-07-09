/** Live PF2e statistic rolls. Thin glue over the system API, guarded so a
 *  rejected roll surfaces via Foundry's toast and never throws into React —
 *  same contract as `mutations.ts`. The fast path skips the modifier dialog
 *  (`skipDialog: true`) since the breakdown popup already shows the math;
 *  `rollTargetWithOptions` forces the dialog open (headlessly, see
 *  `checkDialog.ts`) only when the caller has chosen options to apply. */

import type { CheckOptions } from "./checkDialog";
import { queueCheckOptions, clearQueuedCheckOptions } from "./checkDialog";

interface LiveModifier { slug?: string; label?: string; modifier?: number; enabled?: boolean; ignored?: boolean; hideIfDisabled?: boolean; }
interface Statistic {
  roll(args?: Record<string, unknown>): Promise<unknown>;
  check?: { modifiers?: LiveModifier[] };
  modifiers?: LiveModifier[];
}
interface RollActor {
  skills?: Record<string, Statistic | undefined>;
  saves?: Record<string, Statistic | undefined>;
  perception?: Statistic;
}

function getActor(actorId: string): RollActor | undefined {
  return (game as any).actors.get(actorId) as RollActor | undefined;
}

async function guard(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (err) {
    console.error("[pf2e-mobile] roll failed", err);
    (ui as any)?.notifications?.error?.("Roll failed — see console.");
  }
}

export function rollSkill(actorId: string, slug: string): Promise<void> {
  return guard(() => getActor(actorId)!.skills![slug]!.roll({ skipDialog: true }));
}
export function rollSave(actorId: string, slug: string): Promise<void> {
  return guard(() => getActor(actorId)!.saves![slug]!.roll({ skipDialog: true }));
}
export function rollPerception(actorId: string): Promise<void> {
  return guard(() => getActor(actorId)!.perception!.roll({ skipDialog: true }));
}

/** A roll trigger carried on a BreakdownRequest so CharacterSheet can dispatch
 *  the right statistic when its Roll button is tapped. */
export type RollTarget =
  | { kind: "skill"; slug: string }
  | { kind: "save"; slug: string }
  | { kind: "perception" };

export function rollTarget(actorId: string, target: RollTarget): Promise<void> {
  if (target.kind === "skill") return rollSkill(actorId, target.slug);
  if (target.kind === "save") return rollSave(actorId, target.slug);
  return rollPerception(actorId);
}

/** A single modifier row for the check-options sheet (Task 9's UI). */
export interface CheckRowView { slug: string; label: string; value: number; enabled: boolean; }

function liveStatistic(actorId: string, target: RollTarget): Statistic | undefined {
  const a = getActor(actorId);
  if (!a) return undefined;
  if (target.kind === "skill") return a.skills?.[target.slug];
  if (target.kind === "save") return a.saves?.[target.slug];
  return a.perception;
}

const checkModifiers = (s?: Statistic) => s?.check?.modifiers ?? s?.modifiers ?? [];

/** List a check's modifier rows for display — mirrors `previewStrikeAttack`'s
 *  visibility rule: shown when enabled, or disabled-but-not-hidden. */
export function readCheckRows(actorId: string, target: RollTarget): CheckRowView[] {
  return checkModifiers(liveStatistic(actorId, target))
    .filter((m) => m.enabled || !m.hideIfDisabled)
    .map((m) => ({ slug: m.slug ?? "", label: m.label ?? "", value: m.modifier ?? 0, enabled: m.enabled ?? false }));
}

/** Recompute the check total with toggles/customs applied, via PF2e's own
 *  stacking (a throwaway StatisticModifier over cloned modifiers — the live
 *  statistic is never touched). Null when the PF2e globals are unavailable. */
export function previewCheckTotal(actorId: string, target: RollTarget, opts: CheckOptions): number | null {
  try {
    const pf2e = (game as any)?.pf2e;
    if (!pf2e?.Modifier || !pf2e?.StatisticModifier) return null;
    const disabled = new Set(opts.disabledSlugs ?? []);
    const enabled = new Set(opts.enabledSlugs ?? []);
    const mods = checkModifiers(liveStatistic(actorId, target)).map((m: any) => {
      const c = m.clone?.() ?? new pf2e.Modifier(m);
      if (disabled.has(c.slug ?? "")) c.ignored = true;
      if (enabled.has(c.slug ?? "")) c.ignored = false;
      return c;
    });
    for (const c of opts.custom ?? []) {
      mods.push(new pf2e.Modifier({ label: c.label, modifier: c.value, type: c.type }));
    }
    return new pf2e.StatisticModifier("preview", mods).totalModifier ?? null;
  } catch (err) {
    console.error("[pf2e-mobile] check preview failed", err);
    return null;
  }
}

/** Roll with dialog-parity options. No options → the fast skipDialog path; any
 *  option → force PF2e's dialog and let the headless driver apply + resolve it. */
export function rollTargetWithOptions(actorId: string, target: RollTarget, opts: CheckOptions): Promise<void> {
  const empty = !opts.disabledSlugs?.length && !opts.enabledSlugs?.length && !opts.custom?.length && opts.rollTwice === undefined;
  if (empty) return rollTarget(actorId, target);
  return guard(async () => {
    const stat = liveStatistic(actorId, target);
    if (!stat) throw new Error(`no statistic for ${JSON.stringify(target)}`);
    queueCheckOptions(opts);
    try {
      await stat.roll({ skipDialog: false });
    } finally {
      clearQueuedCheckOptions();
    }
  });
}
