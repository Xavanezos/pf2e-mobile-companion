import { describe, it, expect } from "vitest";
import { ENCOUNTER_REFRESH_HOOKS } from "../src/app/combat/useEncounter";

describe("ENCOUNTER_REFRESH_HOOKS", () => {
  it("re-reads game.combat when the tracker switches encounters on a scene change", () => {
    // game.combat is ui.combat.viewed; a pull/scene switch redraws the canvas and
    // re-renders the tracker without touching any combat document.
    expect(ENCOUNTER_REFRESH_HOOKS).toContain("canvasReady");
    expect(ENCOUNTER_REFRESH_HOOKS).toContain("renderCombatTracker");
  });

  it("still follows combat and combatant document changes", () => {
    for (const h of ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"]) {
      expect(ENCOUNTER_REFRESH_HOOKS).toContain(h);
    }
  });
});
