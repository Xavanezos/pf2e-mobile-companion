import { useMemo } from "react";
import { useFoundryHook } from "../useFoundryHook";
import { useBatchedRefresh } from "../useBatchedRefresh";
import { buildSceneView } from "../../foundry/scene/view";
import { viewedScene } from "../../foundry/canvas/lifecycle";
import type { SceneView } from "../../foundry/scene/types";

/** Live battle-map view for the active character. Synchronous data-prep (like
 *  `useEncounter`): re-preps on the scene/token/actor/combat hooks so moves,
 *  HP changes, and turn changes reflect within ~1s. Returns null when there is
 *  no viewed/active scene → the tab's empty state. Preps from the VIEWED scene
 *  (the canvas's), not `scenes.active` — a GM pull parks a player on a scene that
 *  isn't the active one, and the popup/drag data must match what the canvas draws. */
export function useScene(actorId: string | null): SceneView | null {
  const [version, requestRefresh] = useBatchedRefresh();

  useFoundryHook("canvasReady", requestRefresh); // scene switch → new viewed scene
  useFoundryHook("updateToken", requestRefresh);
  useFoundryHook("createToken", requestRefresh);
  useFoundryHook("deleteToken", requestRefresh);
  useFoundryHook("updateScene", requestRefresh);
  useFoundryHook("createScene", requestRefresh);
  useFoundryHook("deleteScene", requestRefresh);
  useFoundryHook("updateActor", requestRefresh);
  useFoundryHook("createItem", requestRefresh);
  useFoundryHook("updateItem", requestRefresh);
  useFoundryHook("deleteItem", requestRefresh);
  useFoundryHook("updateCombat", requestRefresh);
  useFoundryHook("targetToken", requestRefresh);

  return useMemo(() => {
    const scene = viewedScene();
    if (!scene?.dimensions) return null;
    const isGM = !!(game as any)?.user?.isGM;
    const c = (game as any)?.combat?.combatant;
    const currentTokenId =
      c && c.sceneId === scene.id ? (c.tokenId ?? c.token?.id ?? null) : null;
    const targetedIds = ((game as any)?.user?.targets?.ids ?? []) as string[];
    // Read the background from `_source` to avoid Foundry v14's deprecated
    // `Scene#background` getter (which warns on every render); the value is the
    // same. Tokens stay the live collection (the mapper handles `{ contents }`).
    const g = scene.grid;
    const sceneArg = {
      id: scene.id,
      background: { src: scene._source?.background?.src ?? scene.background?.src ?? null },
      grid: g
        ? { type: g.type ?? 1, color: String(g.color ?? "#000000"), alpha: typeof g.alpha === "number" ? g.alpha : 0.2, distance: typeof g.distance === "number" ? g.distance : 5 }
        : null,
      tokens: scene.tokens,
    };
    return buildSceneView(sceneArg, scene.dimensions, { isGM, characterActorId: actorId, currentTokenId, targetedIds });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, actorId]);
}
