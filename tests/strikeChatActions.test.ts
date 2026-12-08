import { describe, it, expect, beforeEach } from "vitest";
import { startAttackCardDamage, attackCardLabel } from "../src/foundry/actor/strikeChatActions";
import { onRenderDialog, DamageSession } from "../src/foundry/actor/dialogSession";

let duringRoll: (() => void) | null = null;

interface Call { method: string; args: unknown[]; }

function stub(): Call[] {
  const calls: Call[] = [];
  const formulaFor = (m: string, a: unknown[]) =>
    (a[0] as { getFormula?: boolean })?.getFormula ? (m === "critical" ? "2d8+8 slashing" : "1d8+4 slashing") : undefined;
  const strike = {
    label: "Longsword",
    damage: (...a: unknown[]) => { calls.push({ method: "damage", args: a }); duringRoll?.(); return Promise.resolve(formulaFor("damage", a)); },
    critical: (...a: unknown[]) => { calls.push({ method: "critical", args: a }); duringRoll?.(); return Promise.resolve(formulaFor("critical", a)); },
  };
  const message = { _attack: strike, item: { name: "Longsword" } };
  (globalThis as { game?: unknown }).game = {
    messages: { get: (id: string) => (id === "m1" ? message : null) },
    user: { settings: { showDamageDialogs: false } },
  };
  (globalThis as { ui?: unknown }).ui = { notifications: { error: () => {} } };
  (globalThis as { PointerEvent?: unknown }).PointerEvent = class {
    shiftKey: boolean;
    constructor(public type: string, init?: { shiftKey?: boolean }) { this.shiftKey = !!init?.shiftKey; }
  } as unknown;
  return calls;
}

describe("strike chat actions", () => {
  let calls: Call[];
  beforeEach(() => { duringRoll = null; calls = stub(); });

  const dialog = () => ({ element: Object.assign([], { hide: () => {} }), getData: async () => ({}), close: () => {} });

  it("starts damage via the message's resolved strike with the damage dialog forced open", async () => {
    duringRoll = () => onRenderDialog("damage", dialog());
    const session = await startAttackCardDamage("m1");
    expect(calls[0].method).toBe("damage");
    const event = (calls[0].args[0] as { event?: { type?: string; shiftKey?: boolean } }).event;
    expect(event?.type).toBe("click");
    expect(event?.shiftKey).toBe(true); // showDamageDialogs=false → forcing it needs shiftKey true
    expect(session).toBeInstanceOf(DamageSession);
  });

  it("starts critical when critical:true", async () => {
    duringRoll = () => onRenderDialog("damage", dialog());
    await startAttackCardDamage("m1", { critical: true });
    expect(calls[0].method).toBe("critical");
  });

  it("returns the strike label for the popup title", () => {
    expect(attackCardLabel("m1")).toBe("Longsword");
  });

  it("returns null when the message has no strike", async () => {
    expect(await startAttackCardDamage("missing")).toBeNull();
    expect(calls).toEqual([]);
  });
});
