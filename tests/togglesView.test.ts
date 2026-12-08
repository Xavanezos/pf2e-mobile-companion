import { describe, it, expect } from "vitest";
import { buildTogglesView } from "../src/foundry/actor/toggles";
import type { TogglesActorLike } from "../src/foundry/actor/types";

describe("buildTogglesView", () => {
  it("flattens actions-placement toggles across domains, mapping checked/enabled", () => {
    const actor: TogglesActorLike = {
      synthetics: {
        toggles: {
          "all": { "rage": { itemId: "i1", label: "Rage", placement: "actions", domain: "all", option: "rage", checked: true, enabled: true } },
          "attack-roll": { "panache": { itemId: "i2", label: "Panache", placement: "actions", domain: "attack-roll", option: "panache", checked: false, enabled: true } },
        },
      },
    };
    expect(buildTogglesView(actor)).toEqual([
      { domain: "all", option: "rage", itemId: "i1", label: "Rage", checked: true, enabled: true, suboptions: [] },
      { domain: "attack-roll", option: "panache", itemId: "i2", label: "Panache", checked: false, enabled: true, suboptions: [] },
    ]);
  });

  it("renders alwaysActive toggles as checked-but-disabled", () => {
    const actor: TogglesActorLike = {
      synthetics: {
        toggles: { "all": { "stance": { itemId: "i3", label: "Stance", placement: "actions", domain: "all", option: "stance", checked: true, enabled: true, alwaysActive: true } } },
      },
    };
    expect(buildTogglesView(actor)).toEqual([
      { domain: "all", option: "stance", itemId: "i3", label: "Stance", checked: true, enabled: false, suboptions: [] },
    ]);
  });

  it("excludes non-actions placements and tolerates missing synthetics", () => {
    const actor: TogglesActorLike = {
      synthetics: { toggles: { "d": { "x": { itemId: "i", label: "X", placement: "encounter", domain: "d", option: "x", checked: false, enabled: true } } } },
    };
    expect(buildTogglesView(actor)).toEqual([]);
    expect(buildTogglesView({})).toEqual([]);
  });

  it("carries a toggle's suboptions with localized labels and the current selection", () => {
    (globalThis as { game?: unknown }).game = {
      i18n: { localize: (k: string) => ({ "PF2E.Mortal": "Mortal Weakness", "PF2E.Antithesis": "Personal Antithesis" })[k] ?? k },
    };
    const actor: TogglesActorLike = {
      synthetics: {
        toggles: {
          "all": {
            "exploit": {
              itemId: "i4", label: "Exploit Vulnerability", placement: "actions", domain: "all", option: "exploit", checked: true, enabled: true,
              suboptions: [
                { value: "mortal-weakness", label: "PF2E.Mortal", selected: false },
                { value: "personal-antithesis", label: "PF2E.Antithesis", selected: true },
              ],
            },
          },
        },
      },
    };
    expect(buildTogglesView(actor)[0].suboptions).toEqual([
      { value: "mortal-weakness", label: "Mortal Weakness", selected: false },
      { value: "personal-antithesis", label: "Personal Antithesis", selected: true },
    ]);
    delete (globalThis as { game?: unknown }).game;
  });

  it("returns the toggles of a requested placement (the sheet's spellcasting group)", () => {
    const actor: TogglesActorLike = {
      synthetics: {
        toggles: {
          "all": {
            "rage": { itemId: "i1", label: "Rage", placement: "actions", domain: "all", option: "rage", checked: false, enabled: true },
            "cascade": { itemId: "i5", label: "Spell Toggle", placement: "spellcasting", domain: "all", option: "cascade", checked: false, enabled: true },
          },
        },
      },
    };
    expect(buildTogglesView(actor, "spellcasting").map((t) => t.option)).toEqual(["cascade"]);
    expect(buildTogglesView(actor).map((t) => t.option)).toEqual(["rage"]);
  });
});
