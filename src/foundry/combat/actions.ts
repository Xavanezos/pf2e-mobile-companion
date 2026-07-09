/** Guarded combat dispatches. Thin glue over the live `game.combat`; a rejected
 *  call (e.g. a player lacking turn-control permission) surfaces via Foundry's
 *  toast and never throws into React — same contract as `rolls.ts`/`hotbar.ts`. */

import type { CheckOptions } from "../actor/checkDialog";
import { queueCheckOptions, clearQueuedCheckOptions } from "../actor/checkDialog";

interface LiveActor {
  system?: { initiative?: { statistic?: string } };
  update?(data: Record<string, unknown>): Promise<unknown>;
  // getActiveTokens(linked, document): `linked` already defaults to false (unlinked
  // tokens are returned too) — passed explicitly for clarity; `document: true` returns
  // TokenDocument (has `.parent` → the Scene) instead of the canvas PlaceableObject.
  // Verified against the Foundry v14 API docs (foundryvtt.com/api/v14/.../Actor.html) —
  // this module targets v14 (see public/module.json's compatibility.verified).
  getActiveTokens?(linked?: boolean, document?: boolean): { id?: string; parent?: { id?: string } | null }[];
}

interface LiveEncounter {
  combatant?: { actor?: { id?: string } | null } | null;
  rollInitiative?(ids: string[], options?: Record<string, unknown>): Promise<unknown>;
  nextTurn?(): Promise<unknown>;
  // Combatant's schema fields are actorId/tokenId/sceneId (Foundry v14 API docs,
  // foundryvtt.com/api/v14/.../Combatant.html) — this is the same low-level call
  // desktop's TokenDocument#toggleCombatant / TokenDocument.createCombatants make
  // when a player adds their own token to the tracker from the token HUD.
  createEmbeddedDocuments?(type: string, data: Record<string, unknown>[]): Promise<{ id?: string }[]>;
}

function activeEncounter(): LiveEncounter | undefined {
  return (game as any)?.combat as LiveEncounter | undefined;
}

async function guard(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (err) {
    console.error("[pf2e-mobile] combat action failed", err);
    (ui as any)?.notifications?.error?.("Action failed — see console.");
  }
}

/** Create this character's combatant in the active encounter from their token on
 *  the viewed scene — what desktop's tracker/sheet does implicitly. Null when the
 *  character has no token there or creation fails (toast, caller aborts). */
async function ensureCombatant(combat: LiveEncounter, actorId: string): Promise<string | null> {
  const actor = (game as any)?.actors?.get(actorId) as LiveActor | undefined;
  const token = actor?.getActiveTokens?.(false, true)?.[0];
  if (!token?.id) {
    (ui as any)?.notifications?.warn?.("Your character has no token on this scene.");
    return null;
  }
  const created = await combat.createEmbeddedDocuments?.("Combatant", [
    { actorId, tokenId: token.id, sceneId: token.parent?.id },
  ]);
  const id = created?.[0]?.id ?? null;
  if (!id) {
    console.error("[pf2e-mobile] combatant creation returned no id", created);
    (ui as any)?.notifications?.error?.("Couldn't join the encounter — see console.");
  }
  return id;
}

/** Roll a combatant's initiative using the chosen statistic. PF2e locks
 *  `actor.initiative` to one statistic at build time (set on the sheet), so we
 *  set `system.initiative.statistic` first (exactly what the sheet's selector
 *  does) and only when it changes, then roll. `skipDialog: true` mirrors every
 *  other roll in the app (`rolls.ts`) — it's a UX choice, not a workaround: the
 *  fast path skips PF2e's own dialog because the breakdown/options sheet already
 *  covers the same ground. `combatantId: null` means the character hasn't joined
 *  the encounter yet (the UI has no combatant to hand it); `ensureCombatant`
 *  creates one from their token first, mirroring desktop's tracker/token-HUD
 *  "join combat" toggle.
 *
 *  `opts` carries modifier-sheet choices (Task 9's `CheckOptionsModal`) — same
 *  dialog-parity mechanism as `rollTargetWithOptions` in `rolls.ts`: with no
 *  options the fast `skipDialog: true` path is unchanged; with options queued,
 *  the dialog is deliberately forced open (`skipDialog: false`) so
 *  `checkDialog.ts`'s render hook can apply them and resolve it headlessly — no
 *  UI is shown either way. (Separately, popup surfacing landed in v1.2.0 so that
 *  *other* native dialogs render over the takeover instead of being invisibly
 *  stuck in hidden chrome; this forced path doesn't rely on or interact with
 *  that fix.) The queue is one-shot and cleared in `finally` even if the roll
 *  rejects, so a stale queue never leaks into the next unrelated check. */
export function rollInitiativeWith(
  actorId: string,
  combatantId: string | null,
  statistic: string,
  opts?: CheckOptions,
): Promise<void> {
  return guard(async () => {
    const combat = activeEncounter();
    if (!combat?.rollInitiative) throw new Error("no active encounter");
    const id = combatantId ?? (await ensureCombatant(combat, actorId));
    if (!id) return; // no token / creation failed — already toasted
    const actor = (game as any)?.actors?.get(actorId) as LiveActor | undefined;
    if (actor?.update && actor.system?.initiative?.statistic !== statistic) {
      await actor.update({ "system.initiative.statistic": statistic });
    }
    const hasOpts = !!(opts && (opts.disabledSlugs?.length || opts.enabledSlugs?.length || opts.custom?.length || opts.rollTwice !== undefined));
    if (!hasOpts) return void (await combat.rollInitiative([id], { skipDialog: true }));
    queueCheckOptions(opts!);
    try {
      await combat.rollInitiative([id], { skipDialog: false });
    } finally {
      clearQueuedCheckOptions();
    }
  });
}

/** End the active character's turn by advancing the encounter. Only fires when
 *  it is actually that character's turn; Foundry permission-checks the update
 *  server-side, so a player without turn-control permission gets a toast. */
export function endTurn(actorId: string | null): Promise<void> {
  return guard(async () => {
    const combat = activeEncounter();
    if (!combat?.nextTurn) throw new Error("no active encounter");
    if ((combat.combatant?.actor?.id ?? null) !== actorId) return; // not your turn → no-op
    await combat.nextTurn();
  });
}
