import { describe, it, expect } from "vitest";
import {
  mapWorldMacros,
  mapPackIndex,
  firstFreeHotbarSlot,
  findImportedCopy,
} from "../src/foundry/macros/library";

describe("mapWorldMacros", () => {
  it("maps visible world macros to picker entries with a world uuid", () => {
    const entries = mapWorldMacros([
      { id: "m1", name: "Heal", img: "icons/heal.png", visible: true },
      { id: "m2", name: "Hidden", img: null, visible: false },
      { id: "m3", name: "Taunt", img: null },
    ]);
    expect(entries).toEqual([
      { uuid: "Macro.m1", name: "Heal", img: "icons/heal.png" },
      { uuid: "Macro.m3", name: "Taunt", img: null },
    ]);
  });

  it("sorts entries by name", () => {
    const entries = mapWorldMacros([
      { id: "b", name: "Zap" },
      { id: "a", name: "Aid" },
    ]);
    expect(entries.map((e) => e.name)).toEqual(["Aid", "Zap"]);
  });
});

describe("mapPackIndex", () => {
  it("maps index rows to picker entries using each row's uuid", () => {
    const entries = mapPackIndex([
      { uuid: "Compendium.world.macros.Macro.x1", name: "Rally", img: "icons/rally.png" },
      { uuid: "Compendium.world.macros.Macro.x2", name: "Charge" },
    ]);
    expect(entries).toEqual([
      { uuid: "Compendium.world.macros.Macro.x2", name: "Charge", img: null },
      { uuid: "Compendium.world.macros.Macro.x1", name: "Rally", img: "icons/rally.png" },
    ]);
  });

  it("skips rows without a uuid", () => {
    expect(mapPackIndex([{ name: "broken" }])).toEqual([]);
  });
});

describe("firstFreeHotbarSlot", () => {
  it("returns 1 for an empty hotbar", () => {
    expect(firstFreeHotbarSlot({})).toBe(1);
  });

  it("fills the lowest gap first", () => {
    expect(firstFreeHotbarSlot({ 1: "a", 2: "b", 4: "c" })).toBe(3);
  });

  it("returns null when all 50 slots are taken", () => {
    const full: Record<number, string> = {};
    for (let i = 1; i <= 50; i++) full[i] = `m${i}`;
    expect(firstFreeHotbarSlot(full)).toBeNull();
  });
});

describe("findImportedCopy", () => {
  const uuid = "Compendium.world.macros.Macro.x1";

  it("finds a world macro imported from the same compendium entry (v12+ _stats)", () => {
    const copy = { id: "w1", _stats: { compendiumSource: uuid } };
    expect(findImportedCopy([{ id: "w0" }, copy], uuid)).toBe(copy);
  });

  it("falls back to the legacy core.sourceId flag", () => {
    const copy = { id: "w1", flags: { core: { sourceId: uuid } } };
    expect(findImportedCopy([copy], uuid)).toBe(copy);
  });

  it("returns null when nothing matches", () => {
    expect(findImportedCopy([{ id: "w1", _stats: { compendiumSource: "other" } }], uuid)).toBeNull();
  });
});
