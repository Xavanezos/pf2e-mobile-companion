import { describe, it, expect, beforeEach } from "vitest";
import {
  startStrikeAttack,
  startStrikeDamage,
  runAuxiliaryAction,
  setStrikeAmmo,
} from "../src/foundry/actor/strikeActions";
import { applyDisabledSlugsToCheck, onRenderCheckDialog } from "../src/foundry/actor/checkDialog";
import { onRenderDialog, CheckSession, DamageSession } from "../src/foundry/actor/dialogSession";

interface Call { method: string; args: unknown[]; }

/** Optional callback fired by the roll stubs WHILE a roll is in flight — used to
 *  simulate PF2e rendering its modifier dialog so the render-hook path runs mid-roll. */
let duringRoll: (() => void) | null = null;

function stub(): Call[] {
  const calls: Call[] = [];
  // Two modifiers; `calculateTotal` mimics PF2e: ignored → enabled false, total = Σ enabled.
  const modifiers = [
    { slug: "ability", label: "Strength", modifier: 4, enabled: true, ignored: false, hideIfDisabled: false },
    { slug: "potency", label: "Potency", modifier: 1, enabled: true, ignored: false, hideIfDisabled: false },
  ];
  const variant = (i: number, penalty: number) => ({
    penalty,
    roll: (...args: unknown[]) => {
      duringRoll?.(); // simulate PF2e rendering the modifier dialog mid-roll
      calls.push({ method: `variant${i}.roll`, args });
      return Promise.resolve();
    },
  });
  const formulaFor = (m: string, a: unknown[]) =>
    (a[0] as { getFormula?: boolean })?.getFormula ? (m === "critical" ? "2d8+8" : "1d8+4") : undefined;
  const strike = {
    slug: "longsword",
    variants: [variant(0, 0), variant(1, -5), variant(2, -10)],
    modifiers,
    totalModifier: 5,
    calculateTotal() {
      calls.push({ method: "calculateTotal", args: [] });
      for (const m of modifiers) m.enabled = !m.ignored;
      this.totalModifier = modifiers.filter((m) => m.enabled).reduce((t, m) => t + m.modifier, 0);
    },
    damage: (...args: unknown[]) => { calls.push({ method: "damage", args }); duringRoll?.(); return Promise.resolve(formulaFor("damage", args)); },
    critical: (...args: unknown[]) => { calls.push({ method: "critical", args }); duringRoll?.(); return Promise.resolve(formulaFor("critical", args)); },
    auxiliaryActions: [{ execute: (...args: unknown[]) => { calls.push({ method: "aux.execute", args }); return Promise.resolve(); } }],
    item: { id: "w1", update: (...args: unknown[]) => { calls.push({ method: "item.update", args }); return Promise.resolve(); } },
  };
  const actor = { system: { actions: [strike] } };
  (globalThis as { game?: unknown }).game = {
    actors: { get: () => actor },
    user: { settings: { showCheckDialogs: true, showDamageDialogs: false } },
  };
  (globalThis as { ui?: unknown }).ui = { notifications: { error: () => {} } };
  (globalThis as { PointerEvent?: unknown }).PointerEvent = class {
    shiftKey: boolean;
    constructor(public type: string, init?: { shiftKey?: boolean }) { this.shiftKey = !!init?.shiftKey; }
  } as unknown;
  return calls;
}

describe("strike actions", () => {
  let calls: Call[];
  beforeEach(() => { duringRoll = null; calls = stub(); });

  const checkDialog = () => ({
    check: {
      modifiers: [{ slug: "ability", label: "Strength", modifier: 4, enabled: true, ignored: false }],
      totalModifier: 4,
      calculateTotal() {},
      push: () => 1,
      delete: () => true,
    },
    context: {},
    element: { hide: () => {} },
    resolve: () => {},
    close: () => {},
  });

  it("starts the chosen MAP variant with the modifier dialog forced open (shiftKey inverts showCheckDialogs)", async () => {
    const dialog = checkDialog();
    duringRoll = () => onRenderDialog("check", dialog);
    const session = await startStrikeAttack("a", 0, 1);
    expect(calls[0].method).toBe("variant1.roll");
    const arg = calls[0].args[0] as { event?: { type?: string; shiftKey?: boolean } };
    expect(arg.event?.type).toBe("click");
    expect(arg.event?.shiftKey).toBe(false); // showCheckDialogs=true → forcing the dialog needs shiftKey false
    expect(session).toBeInstanceOf(CheckSession);
    expect(session?.rows.map((r) => r.slug)).toEqual(["ability"]);
  });

  it("resolves null when the attack ends without a dialog", async () => {
    expect(await startStrikeAttack("a", 0, 0)).toBeNull();
  });

  it("the dialog hook is inert when no strike roll queued slugs", () => {
    const checkModifiers = [{ slug: "ability", ignored: false }];
    let resolved = false;
    onRenderCheckDialog({ check: { modifiers: checkModifiers, calculateTotal() {} }, resolve: () => { resolved = true; } });
    expect(checkModifiers[0].ignored).toBe(false); // untouched — left for the real (non-mobile) dialog
    expect(resolved).toBe(false);
  });

  it("applyDisabledSlugsToCheck disables matching modifiers (by slug) and recomputes", () => {
    const mods = [{ slug: "a", ignored: false }, { slug: "b", ignored: false }];
    let calc = 0;
    applyDisabledSlugsToCheck({ modifiers: mods, calculateTotal: () => { calc++; } }, ["b"]);
    expect(mods.map((m) => m.ignored)).toEqual([false, true]);
    expect(calc).toBe(1);
  });

  const damageDialog = () => ({ element: Object.assign([], { hide: () => {} }), getData: async () => ({}), close: () => {} });

  it("starts damage and critical with the damage dialog forced open (shiftKey inverts showDamageDialogs)", async () => {
    duringRoll = () => onRenderDialog("damage", damageDialog());
    const dmg = await startStrikeDamage("a", 0, false);
    const crit = await startStrikeDamage("a", 0, true);
    expect(calls.map((c) => c.method)).toEqual(["damage", "critical"]);
    const dmgArg = calls[0].args[0] as { event?: { shiftKey?: boolean } };
    expect(dmgArg.event?.shiftKey).toBe(true); // showDamageDialogs=false → forcing it needs shiftKey true
    expect(dmg).toBeInstanceOf(DamageSession);
    expect(crit).toBeInstanceOf(DamageSession);
  });

  it("runs an auxiliary action by index", async () => {
    await runAuxiliaryAction("a", 0, 0);
    expect(calls.map((c) => c.method)).toEqual(["aux.execute"]);
  });

  it("sets the selected ammo on the strike's weapon item", async () => {
    await setStrikeAmmo("a", 0, "ammo1");
    expect(calls[0].method).toBe("item.update");
    expect(calls[0].args[0]).toEqual({ system: { selectedAmmoId: "ammo1" } });
  });

  it("clears ammo with null", async () => {
    await setStrikeAmmo("a", 0, null);
    expect(calls[0].args[0]).toEqual({ system: { selectedAmmoId: null } });
  });

  it("never throws / returns null when the strike, variant, or aux is missing", async () => {
    expect(await startStrikeAttack("a", 99, 0)).toBeNull();
    expect(await startStrikeAttack("a", 0, 9)).toBeNull();
    expect(await startStrikeDamage("a", 99, false)).toBeNull();
    await expect(runAuxiliaryAction("a", 0, 9)).resolves.toBeUndefined();
    expect(calls).toEqual([]);
  });
});
