import { useMemo } from "react";
import { useFoundryHook } from "../useFoundryHook";
import { useBatchedRefresh } from "../useBatchedRefresh";
import { buildEncounterView } from "../../foundry/combat/view";
import type { EncounterLike, EncounterView } from "../../foundry/combat/types";

/** `game.combat` is the tracker's viewed encounter. A GM pull or scene switch
 *  changes it by redrawing the canvas and re-rendering the tracker, without any
 *  combat document hook — so those two events must refresh the tab too, or it
 *  keeps showing the previous scene's encounter. */
export const ENCOUNTER_REFRESH_HOOKS = [
  "canvasReady",
  "renderCombatTracker",
  "updateCombat",
  "createCombat",
  "deleteCombat",
  "createCombatant",
  "updateCombatant",
  "deleteCombatant",
] as const;

/** Live encounter view for the active character. Synchronous data-prep (like
 *  `useToggles`/`useHotbar`): re-preps on every combat document hook so round,
 *  turn, roster, and initiative changes reflect within ~1s. Returns null when
 *  there is no active encounter (`game.combat` is null) → the tab's empty state. */
export function useEncounter(actorId: string | null): EncounterView | null {
  const [version, requestRefresh] = useBatchedRefresh();

  for (const hook of ENCOUNTER_REFRESH_HOOKS) useFoundryHook(hook, requestRefresh);

  return useMemo(() => {
    const combat = (game as any)?.combat as EncounterLike | null | undefined;
    if (!combat) return null;
    const isGM = !!(game as any)?.user?.isGM;
    return buildEncounterView(combat, { isGM, characterActorId: actorId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, actorId]);
}
