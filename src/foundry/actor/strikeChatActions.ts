/** Live strike-card actions driven from the mobile chat feed. A posted attack
 *  card's Damage/Crit buttons are dead on mobile (their native handlers target a
 *  canvas token / a hidden dialog), so we resolve the strike from the message and
 *  start its damage roll ourselves, handing PF2e's damage dialog to the app's sheet
 *  (`dialogSession.ts`). PF2e posts the resulting damage card, which flows through
 *  the existing chat feed. */

import { captureDialog, DamageSession } from "./dialogSession";
import { showDialogEvent } from "./strikeActions";

type Dict = Record<string, unknown>;

interface LiveStrike {
  label?: string;
  damage?: (args?: Dict) => Promise<unknown>;
  critical?: (args?: Dict) => Promise<unknown>;
}

/** Resolve the strike a posted attack message came from. PF2e exposes `_attack`
 *  (its own resolver); fall back to matching the roll/context `identifier`
 *  ("<itemId>.<slug>.<melee|ranged>") against the speaker actor's prepared strikes. */
function resolveAttack(messageId: string): LiveStrike | null {
  const msg = (game as any)?.messages?.get(messageId);
  if (!msg) return null;
  const direct = msg._attack as LiveStrike | undefined;
  if (direct) return direct;
  const actor = msg.speakerActor ?? (game as any)?.actors?.get(msg.speaker?.actor);
  const context = msg.flags?.pf2e?.context;
  const roll = (msg.rolls ?? []).find((r: any) => r?.options?.identifier);
  const identifier: string | undefined = roll?.options?.identifier ?? context?.identifier;
  const [itemId, slug] = identifier?.split(".") ?? [];
  const strike = (actor?.system?.actions ?? []).find((s: any) => s.slug === slug && s.item?.id === itemId);
  return (strike as LiveStrike) ?? null;
}

/** Start the damage (or critical) roll for a posted attack card and return its
 *  open damage dialog, or null when the message has no strike. */
export async function startAttackCardDamage(messageId: string, opts: { critical?: boolean } = {}): Promise<DamageSession | null> {
  const strike = resolveAttack(messageId);
  const method = opts.critical ? strike?.critical : strike?.damage;
  if (!strike || !method) return null;
  const app = await captureDialog("damage", () => method.call(strike, showDialogEvent("showDamageDialogs")));
  return app ? new DamageSession(app) : null;
}

/** The strike/weapon name for a posted attack card (popup title). */
export function attackCardLabel(messageId: string): string {
  const msg = (game as any)?.messages?.get(messageId);
  return resolveAttack(messageId)?.label ?? msg?.item?.name ?? "Strike";
}
