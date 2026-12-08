/** Live PF2e strike rolls for the Actions tab. Thin glue over the system API,
 *  guarded so a rejected roll surfaces via Foundry's toast and never throws into
 *  React — same contract as `rolls.ts`. The strike posts the real attack/damage
 *  card, which flows through the existing chat feed (Chat tab + toast).
 *
 *  We never hold a live strike in React state: the view carries the strike's index
 *  in `actor.system.actions`, and these functions re-read the live strike by it —
 *  exactly how PF2e's own sheet resolves a strike from a clicked button.
 *
 *  Attack and damage rolls open PF2e's modifier dialog (hidden) and return it as a
 *  session (`dialogSession.ts`): the mobile sheet then shows the dialog's final
 *  modifiers — including target- and MAP-dependent ones — and rolls or cancels it. */

import { captureDialog, CheckSession, DamageSession } from "./dialogSession";

type Dict = Record<string, unknown>;

interface StrikeVariant { roll(args?: Dict): Promise<unknown>; penalty?: number; }
interface LiveStrike {
  slug?: string;
  variants?: StrikeVariant[];
  damage?: (args?: Dict) => Promise<unknown>;
  critical?: (args?: Dict) => Promise<unknown>;
  auxiliaryActions?: { execute(args?: Dict): Promise<unknown> }[];
  item?: { update(data: Dict): Promise<unknown> };
}
interface StrikeActor { system?: { actions?: LiveStrike[] }; }

function getStrike(actorId: string, index: number): LiveStrike {
  const actor = (game as any)?.actors?.get(actorId) as StrikeActor | undefined;
  const strike = actor?.system?.actions?.[index];
  if (!strike) throw new Error(`no strike at index ${index} on actor ${actorId}`);
  return strike;
}

function findStrike(actorId: string, index: number): LiveStrike | null {
  return ((game as any)?.actors?.get(actorId) as StrikeActor | undefined)?.system?.actions?.[index] ?? null;
}

async function guard(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (err) {
    console.error("[pf2e-mobile] strike action failed", err);
    (ui as any)?.notifications?.error?.("Strike failed — see console.");
  }
}

/** A click event that FORCES PF2e's dialog open under either user setting:
 *  `eventToRollParams` flips the setting's default when shift is held. PF2e's own
 *  sheet passes `{ event }` to `variant.roll` / `strike.damage`. */
export function showDialogEvent(setting: "showCheckDialogs" | "showDamageDialogs"): Dict {
  const show = !!(game as any)?.user?.settings?.[setting];
  return { event: new PointerEvent("click", { shiftKey: !show }) };
}

/** Start one MAP variant of a strike (variantIndex 0/1/2 → MAP 0/-5/-10) and return its
 *  open attack dialog, or null if the strike is gone or PF2e ends the roll without one. */
export async function startStrikeAttack(actorId: string, strikeIndex: number, variantIndex: number): Promise<CheckSession | null> {
  const variant = findStrike(actorId, strikeIndex)?.variants?.[variantIndex];
  if (!variant) return null;
  const app = await captureDialog("check", () => variant.roll(showDialogEvent("showCheckDialogs")));
  return app ? new CheckSession(app) : null;
}

/** Start a strike's damage (or critical) roll and return its open damage dialog. */
export async function startStrikeDamage(actorId: string, strikeIndex: number, critical: boolean): Promise<DamageSession | null> {
  const strike = findStrike(actorId, strikeIndex);
  const method = critical ? strike?.critical : strike?.damage;
  if (!strike || !method) return null;
  const app = await captureDialog("damage", () => method.call(strike, showDialogEvent("showDamageDialogs")));
  return app ? new DamageSession(app) : null;
}

/** Run a strike's auxiliary action (draw / sheathe / change grip / retrieve …) by
 *  index. It mutates equip state → the `updateItem` hook refreshes the card. */
export function runAuxiliaryAction(actorId: string, strikeIndex: number, auxIndex: number): Promise<void> {
  return guard(() => {
    const aux = getStrike(actorId, strikeIndex).auxiliaryActions?.[auxIndex];
    if (!aux) throw new Error(`no auxiliary action ${auxIndex} on strike ${strikeIndex}`);
    return aux.execute();
  });
}

/** Set (or clear, with null) the selected ammunition on a ranged strike's weapon.
 *  PF2e auto-consumes a round on the attack roll, so rolling is unchanged. */
export function setStrikeAmmo(actorId: string, strikeIndex: number, ammoId: string | null): Promise<void> {
  return guard(() => {
    const weapon = getStrike(actorId, strikeIndex).item;
    if (!weapon?.update) throw new Error(`strike ${strikeIndex} has no weapon item`);
    return weapon.update({ system: { selectedAmmoId: ammoId } });
  });
}
