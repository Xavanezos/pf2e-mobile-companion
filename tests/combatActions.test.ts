import { describe, it, expect } from "vitest";
import { rollInitiativeWith, endTurn } from "../src/foundry/combat/actions";
import { onRenderCheckDialog, hasQueuedCheckOptions } from "../src/foundry/actor/checkDialog";

/** Stub the Foundry globals. `currentStatistic` is the actor's existing initiative
 *  statistic; `currentActorId` sets whose turn it is (omit → no current combatant);
 *  `rejectNext` makes nextTurn() reject (a permission failure); `noCombat` makes
 *  game.combat null. `activeTokens`, when set, stubs `actor.getActiveTokens` (used by
 *  the `combatantId: null` join-encounter path); `createdCombatants`, when set, stubs
 *  `combat.createEmbeddedDocuments`'s resolved value. `setDuringRoll` lets a test hook
 *  a callback into the middle of `rollInitiative` — used to inspect the queued
 *  `CheckOptions` (via `onRenderCheckDialog`, same seam `rolls.test.ts` uses for
 *  `rollTargetWithOptions`) while the roll is still in flight. */
function stub(opts: {
  currentActorId?: string | null;
  rejectNext?: boolean;
  noCombat?: boolean;
  currentStatistic?: string;
  activeTokens?: Array<{ id?: string; parent?: { id?: string } | null }>;
  createdCombatants?: Array<{ id?: string }>;
} = {}) {
  const calls = {
    rolled: [] as Array<{ ids: string[]; options: Record<string, unknown> }>,
    next: 0,
    updates: [] as Record<string, unknown>[],
    created: [] as Array<{ type: string; data: Record<string, unknown>[] }>,
    warned: 0,
    errored: 0,
    getActiveTokensCalls: [] as Array<[boolean | undefined, boolean | undefined]>,
  };
  let duringRoll: (() => void) | null = null;
  const actor = {
    system: { initiative: { statistic: opts.currentStatistic ?? "perception" } },
    update: (data: Record<string, unknown>) => { calls.updates.push(data); return Promise.resolve(true); },
    getActiveTokens: (linked?: boolean, document?: boolean) => {
      calls.getActiveTokensCalls.push([linked, document]);
      return opts.activeTokens ?? [];
    },
  };
  const combat = {
    combatant: "currentActorId" in opts ? { actor: { id: opts.currentActorId } } : null,
    rollInitiative: (ids: string[], options: Record<string, unknown>) => {
      duringRoll?.();
      calls.rolled.push({ ids, options });
      return Promise.resolve(true);
    },
    nextTurn: () => { calls.next += 1; return opts.rejectNext ? Promise.reject(new Error("no permission")) : Promise.resolve(true); },
    createEmbeddedDocuments: (type: string, data: Record<string, unknown>[]) => {
      calls.created.push({ type, data });
      return Promise.resolve(opts.createdCombatants ?? []);
    },
  };
  (globalThis as { game?: unknown }).game = { combat: opts.noCombat ? null : combat, actors: { get: () => actor } };
  (globalThis as { ui?: unknown }).ui = { notifications: { error: () => { calls.errored += 1; }, warn: () => { calls.warned += 1; } } };
  // Object.assign (not spread): `calls`'s scalar counters (warned/errored/next) are
  // reassigned via `+=` by the closures above, so the returned object must be the
  // same reference — a spread copy would freeze their values at zero.
  return Object.assign(calls, { setDuringRoll: (fn: (() => void) | null) => { duringRoll = fn; } });
}

/** Probe whether `CheckOptions` are currently queued: fire a fake dialog render
 *  and see whether the hook resolves it (it only does when something is queued). */
function isQueued(): boolean {
  let resolved = false;
  onRenderCheckDialog({
    check: { modifiers: [], calculateTotal: () => {} },
    resolve: () => { resolved = true; },
    close: () => {},
    element: { hide: () => {} },
  });
  return resolved;
}

describe("rollInitiativeWith", () => {
  it("sets the chosen statistic then rolls with skipDialog (no hidden Foundry dialog)", async () => {
    const calls = stub({ currentStatistic: "perception" });
    await rollInitiativeWith("hero", "c1", "athletics");
    expect(calls.updates).toEqual([{ "system.initiative.statistic": "athletics" }]);
    expect(calls.rolled).toHaveLength(1);
    expect(calls.rolled[0].ids).toEqual(["c1"]);
    expect(calls.rolled[0].options).toMatchObject({ skipDialog: true });
  });

  it("skips the actor update when the chosen statistic already matches", async () => {
    const calls = stub({ currentStatistic: "stealth" });
    await rollInitiativeWith("hero", "c1", "stealth");
    expect(calls.updates).toEqual([]);
    expect(calls.rolled).toHaveLength(1);
    expect(calls.rolled[0].options).toMatchObject({ skipDialog: true });
  });

  it("never throws when there is no active encounter", async () => {
    stub({ noCombat: true });
    await expect(rollInitiativeWith("hero", "c1", "perception")).resolves.toBeUndefined();
  });

  it("creates the combatant from the character's token when joining with combatantId: null", async () => {
    const calls = stub({
      currentStatistic: "perception",
      activeTokens: [{ id: "tok1", parent: { id: "scene1" } }],
      createdCombatants: [{ id: "c9" }],
    });
    await rollInitiativeWith("hero", null, "perception");
    expect(calls.getActiveTokensCalls).toEqual([[false, true]]);
    expect(calls.created).toHaveLength(1);
    expect(calls.created[0].type).toBe("Combatant");
    expect(calls.created[0].data).toEqual([{ actorId: "hero", tokenId: "tok1", sceneId: "scene1" }]);
    expect(calls.rolled).toHaveLength(1);
    expect(calls.rolled[0].ids).toEqual(["c9"]);
    expect(calls.rolled[0].options).toMatchObject({ skipDialog: true });
  });

  it("toasts and never rolls when the character has no token on the scene", async () => {
    const calls = stub({ currentStatistic: "perception", activeTokens: [] });
    await expect(rollInitiativeWith("hero", null, "perception")).resolves.toBeUndefined();
    expect(calls.warned).toBe(1);
    expect(calls.created).toHaveLength(0);
    expect(calls.rolled).toHaveLength(0);
  });

  it("toasts and never rolls when joining the encounter fails (creation returns no id)", async () => {
    const calls = stub({
      currentStatistic: "perception",
      activeTokens: [{ id: "tok1", parent: { id: "scene1" } }],
      createdCombatants: [],
    });
    await expect(rollInitiativeWith("hero", null, "perception")).resolves.toBeUndefined();
    expect(calls.errored).toBe(1);
    expect(calls.rolled).toHaveLength(0);
  });

  it("with opts containing a disabled slug, forces the dialog: queues the options during the roll, clears them after, and rolls with skipDialog: false", async () => {
    const calls = stub({ currentStatistic: "perception" });
    let queuedDuringRoll: boolean | null = null;
    calls.setDuringRoll(() => { queuedDuringRoll = hasQueuedCheckOptions(); });

    await rollInitiativeWith("hero", "c1", "athletics", { disabledSlugs: ["dex"] });

    expect(queuedDuringRoll).toBe(true);
    expect(calls.rolled).toHaveLength(1);
    expect(calls.rolled[0].options).toMatchObject({ skipDialog: false });
    expect(hasQueuedCheckOptions()).toBe(false); // cleared after
  });

  it("with opts containing only enabledSlugs, forces the dialog and rolls with skipDialog: false, clearing the queue after", async () => {
    const calls = stub({ currentStatistic: "perception" });
    let queuedDuringRoll: boolean | null = null;
    calls.setDuringRoll(() => { queuedDuringRoll = hasQueuedCheckOptions(); });

    await rollInitiativeWith("hero", "c1", "athletics", { enabledSlugs: ["frightened"] });

    expect(queuedDuringRoll).toBe(true);
    expect(calls.rolled).toHaveLength(1);
    expect(calls.rolled[0].options).toMatchObject({ skipDialog: false });
    expect(hasQueuedCheckOptions()).toBe(false); // cleared after
  });

  it("still clears the queue when the forced-dialog roll rejects", async () => {
    const calls = stub({ currentStatistic: "perception" });
    calls.setDuringRoll(null);
    (globalThis as { game?: { combat?: { rollInitiative?: unknown } } }).game!.combat!.rollInitiative =
      () => Promise.reject(new Error("boom"));

    await expect(rollInitiativeWith("hero", "c1", "athletics", { custom: [{ label: "Boost", value: 1, type: "circumstance" }] }))
      .resolves.toBeUndefined();
    expect(calls.errored).toBe(1);
    expect(hasQueuedCheckOptions()).toBe(false); // cleared even though the roll rejected
  });

  it("with rollTwice explicitly null still forces the dialog (not the fast path)", async () => {
    const calls = stub({ currentStatistic: "perception" });
    await rollInitiativeWith("hero", "c1", "athletics", { rollTwice: null });
    expect(calls.rolled[0].options).toMatchObject({ skipDialog: false });
  });

  it("with an empty opts object, takes the unchanged fast path (skipDialog: true) and never queues", async () => {
    const calls = stub({ currentStatistic: "perception" });
    await rollInitiativeWith("hero", "c1", "athletics", {});
    expect(calls.rolled).toHaveLength(1);
    expect(calls.rolled[0].options).toMatchObject({ skipDialog: true });
    expect(isQueued()).toBe(false);
  });
});

describe("endTurn", () => {
  it("advances the turn when it is the actor's turn", async () => {
    const calls = stub({ currentActorId: "hero" });
    await endTurn("hero");
    expect(calls.next).toBe(1);
  });
  it("does nothing when it is not the actor's turn", async () => {
    const calls = stub({ currentActorId: "foe" });
    await endTurn("hero");
    expect(calls.next).toBe(0);
  });
  it("swallows a permission rejection (toast, no throw)", async () => {
    stub({ currentActorId: "hero", rejectNext: true });
    await expect(endTurn("hero")).resolves.toBeUndefined();
  });
});
