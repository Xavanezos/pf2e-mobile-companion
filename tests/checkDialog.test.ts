import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  queueCheckOptions,
  clearQueuedCheckOptions,
  onRenderCheckDialog,
  applyDisabledSlugsToCheck,
  applyEnabledSlugsToCheck,
} from "../src/foundry/actor/checkDialog";

interface ModifierCtorArgs { label: string; modifier: number; type: string; }

/** Stubbed `game.pf2e.Modifier` — records the args it was constructed with so tests can
 *  assert the exact shape our code builds, without depending on the real PF2e class. */
function installFakeModifierCtor(): ModifierCtorArgs[] {
  const ctorCalls: ModifierCtorArgs[] = [];
  class FakeModifier {
    label: string;
    modifier: number;
    type: string;
    constructor(args: ModifierCtorArgs) {
      this.label = args.label;
      this.modifier = args.modifier;
      this.type = args.type;
      ctorCalls.push(args);
    }
  }
  (globalThis as { game?: unknown }).game = { pf2e: { Modifier: FakeModifier } };
  return ctorCalls;
}

describe("checkDialog", () => {
  beforeEach(() => {
    clearQueuedCheckOptions();
    (globalThis as { game?: unknown }).game = { pf2e: { Modifier: class {} } };
  });

  it("applies queued disabledSlugs to the check, recomputes, and resolves/closes the dialog headlessly", () => {
    const checkModifiers = [
      { slug: "ability", ignored: false },
      { slug: "frightened", ignored: false },
    ];
    let calc = 0;
    let resolved: boolean | null = null;
    const closed: boolean[] = [];
    const hidden: boolean[] = [];
    const dialog = {
      check: { modifiers: checkModifiers, calculateTotal: () => { calc++; } },
      resolve: (v: boolean) => { resolved = v; },
      close: () => { closed.push(true); },
      element: { hide: () => { hidden.push(true); } },
    };

    queueCheckOptions({ disabledSlugs: ["frightened"] });
    onRenderCheckDialog(dialog);

    expect(checkModifiers.map((m) => m.ignored)).toEqual([false, true]);
    expect(calc).toBe(1);
    expect(hidden).toEqual([true]);
    expect(resolved).toBe(true);
    expect(closed).toEqual([true]);
  });

  it("pushes queued custom modifiers via game.pf2e.Modifier and recalculates", () => {
    const ctorCalls = installFakeModifierCtor();
    const pushed: unknown[] = [];
    let calc = 0;
    let resolved: boolean | null = null;
    const dialog = {
      check: {
        modifiers: [],
        push: (m: unknown) => { pushed.push(m); return 1; },
        calculateTotal: () => { calc++; },
      },
      resolve: (v: boolean) => { resolved = v; },
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ custom: [{ label: "Bardic Boost", value: 2, type: "circumstance" }] });
    onRenderCheckDialog(dialog);

    expect(ctorCalls).toEqual([{ label: "Bardic Boost", modifier: 2, type: "circumstance" }]);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ label: "Bardic Boost", modifier: 2, type: "circumstance" });
    expect(calc).toBe(1);
    expect(resolved).toBe(true);
  });

  it("sets context.rollTwice from the queued option", () => {
    const context: { rollTwice?: "keep-higher" | "keep-lower" | false } = {};
    let resolved: boolean | null = null;
    const dialog = {
      check: { modifiers: [], calculateTotal: () => {} },
      context,
      resolve: (v: boolean) => { resolved = v; },
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ rollTwice: "keep-higher" });
    onRenderCheckDialog(dialog);

    expect(context.rollTwice).toBe("keep-higher");
    expect(resolved).toBe(true);
  });

  it("is one-shot: consumes the queue on the first dialog render, leaving the second untouched", () => {
    const firstModifiers = [{ slug: "ability", ignored: false }];
    let firstResolved = false;
    const firstDialog = {
      check: { modifiers: firstModifiers, calculateTotal: () => {} },
      resolve: () => { firstResolved = true; },
      close: () => {},
      element: { hide: () => {} },
    };
    queueCheckOptions({ disabledSlugs: ["ability"] });
    onRenderCheckDialog(firstDialog);
    expect(firstResolved).toBe(true);

    const secondModifiers = [{ slug: "ability", ignored: false }];
    let secondResolved = false;
    const secondDialog = {
      check: { modifiers: secondModifiers, calculateTotal: () => {} },
      resolve: () => { secondResolved = true; },
      close: () => {},
      element: { hide: () => {} },
    };
    onRenderCheckDialog(secondDialog); // nothing queued this time
    expect(secondModifiers[0].ignored).toBe(false); // untouched
    expect(secondResolved).toBe(false); // left for the real dialog
  });

  it("never hangs when applying the queued options throws — resolve(true) is still called and the dialog still closes", () => {
    let resolved: boolean | null = null;
    let closed = 0;
    const dialog = {
      check: {
        modifiers: [{ slug: "ability", ignored: false }],
        calculateTotal: () => { throw new Error("boom"); },
      },
      resolve: (v: boolean) => { resolved = v; },
      close: () => { closed++; },
      element: { hide: () => {} },
    };

    queueCheckOptions({ disabledSlugs: ["ability"] });
    expect(() => onRenderCheckDialog(dialog)).not.toThrow();
    expect(resolved).toBe(true); // the roll must proceed, never hang
    expect(closed).toBeGreaterThan(0); // the hidden dialog must not leak either
  });

  it("retries close on the next tick — a close ignored mid-render must not leak the hidden dialog", () => {
    vi.useFakeTimers();
    try {
      let closes = 0;
      const dialog = {
        // AppV1 silently ignores close() while still RENDERING, which is when the
        // render hook fires — the deferred retry lands after the render settles.
        check: { modifiers: [], calculateTotal: () => {} },
        resolve: () => {},
        close: () => { closes++; },
        element: { hide: () => {} },
      };
      queueCheckOptions({ disabledSlugs: ["x"] });
      onRenderCheckDialog(dialog);
      expect(closes).toBe(1); // immediate attempt
      vi.runAllTimers();
      expect(closes).toBe(2); // deferred retry after the render tick
    } finally {
      vi.useRealTimers();
    }
  });

  it("applyDisabledSlugsToCheck disables matching modifiers (by slug) and recomputes", () => {
    const mods = [{ slug: "a", ignored: false }, { slug: "b", ignored: false }];
    let calc = 0;
    applyDisabledSlugsToCheck({ modifiers: mods, calculateTotal: () => { calc++; } }, ["b"]);
    expect(mods.map((m) => m.ignored)).toEqual([false, true]);
    expect(calc).toBe(1);
  });

  it("applyEnabledSlugsToCheck un-ignores matching modifiers (by slug) and recomputes", () => {
    const mods = [{ slug: "a", ignored: true }, { slug: "b", ignored: true }];
    let calc = 0;
    applyEnabledSlugsToCheck({ modifiers: mods, calculateTotal: () => { calc++; } }, ["b"]);
    expect(mods.map((m) => m.ignored)).toEqual([true, false]);
    expect(calc).toBe(1);
  });

  it("applies queued enabledSlugs to the check (un-ignoring a listed-but-disabled modifier) and recomputes", () => {
    const checkModifiers = [
      { slug: "ability", ignored: false },
      { slug: "frightened", ignored: true },
    ];
    let calc = 0;
    let resolved: boolean | null = null;
    const dialog = {
      check: { modifiers: checkModifiers, calculateTotal: () => { calc++; } },
      resolve: (v: boolean) => { resolved = v; },
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ enabledSlugs: ["frightened"] });
    onRenderCheckDialog(dialog);

    expect(checkModifiers.map((m) => m.ignored)).toEqual([false, false]);
    expect(calc).toBe(1);
    expect(resolved).toBe(true);
  });

  it("applies disabledSlugs and enabledSlugs together in one dialog pass, recalculating exactly once", () => {
    const checkModifiers = [
      { slug: "ability", ignored: false },
      { slug: "frightened", ignored: true },
    ];
    let calc = 0;
    let resolved: boolean | null = null;
    const dialog = {
      check: { modifiers: checkModifiers, calculateTotal: () => { calc++; } },
      resolve: (v: boolean) => { resolved = v; },
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ disabledSlugs: ["ability"], enabledSlugs: ["frightened"] });
    onRenderCheckDialog(dialog);

    expect(checkModifiers.map((m) => m.ignored)).toEqual([true, false]);
    expect(calc).toBe(1);
    expect(resolved).toBe(true);
  });

  it("is inert when nothing has ever been queued", () => {
    const checkModifiers = [{ slug: "ability", ignored: false }];
    let resolved = false;
    onRenderCheckDialog({
      check: { modifiers: checkModifiers, calculateTotal: () => {} },
      resolve: () => { resolved = true; },
    });
    expect(checkModifiers[0].ignored).toBe(false);
    expect(resolved).toBe(false);
  });

  it("maps rollTwice: null to context.rollTwice === false (the explicit off-sentinel PF2e uses)", () => {
    const context: { rollTwice?: "keep-higher" | "keep-lower" | false } = {};
    let resolved: boolean | null = null;
    const dialog = {
      check: { modifiers: [], calculateTotal: () => {} },
      context,
      resolve: (v: boolean) => { resolved = v; },
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ rollTwice: null });
    onRenderCheckDialog(dialog);

    expect(context.rollTwice).toBe(false);
    expect(resolved).toBe(true);
  });

  it("leaves context.rollTwice untouched when rollTwice is omitted from the queue", () => {
    const context: { rollTwice?: "keep-higher" | "keep-lower" | false } = { rollTwice: "keep-higher" };
    let resolved: boolean | null = null;
    const dialog = {
      check: { modifiers: [], calculateTotal: () => {} },
      context,
      resolve: (v: boolean) => { resolved = v; },
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ disabledSlugs: [] });
    onRenderCheckDialog(dialog);

    expect(context.rollTwice).toBe("keep-higher");
    expect(resolved).toBe(true);
  });

  it("applies both disabledSlugs and custom modifiers when both are queued together in one dialog pass", () => {
    const ctorCalls = installFakeModifierCtor();
    const checkModifiers = [
      { slug: "ability", ignored: false },
      { slug: "frightened", ignored: false },
    ];
    const pushed: unknown[] = [];
    let calcCount = 0;
    let resolved: boolean | null = null;
    const dialog = {
      check: {
        modifiers: checkModifiers,
        push: (m: unknown) => { pushed.push(m); return 1; },
        calculateTotal: () => { calcCount++; },
      },
      resolve: (v: boolean) => { resolved = v; },
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({
      disabledSlugs: ["frightened"],
      custom: [{ label: "Bardic Boost", value: 2, type: "circumstance" }],
    });
    onRenderCheckDialog(dialog);

    expect(checkModifiers.map((m) => m.ignored)).toEqual([false, true]);
    expect(ctorCalls).toEqual([{ label: "Bardic Boost", modifier: 2, type: "circumstance" }]);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ label: "Bardic Boost", modifier: 2, type: "circumstance" });
    expect(calcCount).toBeGreaterThanOrEqual(1);
    expect(resolved).toBe(true);
  });

  it("warns and drops queued custom modifiers when game.pf2e.Modifier is unavailable", () => {
    (globalThis as { game?: unknown }).game = {}; // no pf2e namespace at all
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dialog = {
      check: { modifiers: [], push: () => 1, calculateTotal: () => {} },
      resolve: () => {},
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ custom: [{ label: "Bardic Boost", value: 2, type: "circumstance" }] });
    onRenderCheckDialog(dialog);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("[pf2e-mobile]"));
    warn.mockRestore();
  });

  it("warns and skips the queued rollTwice option when the dialog has no context", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dialog = {
      check: { modifiers: [], calculateTotal: () => {} },
      // no `context` property at all
      resolve: () => {},
      close: () => {},
      element: { hide: () => {} },
    };

    queueCheckOptions({ rollTwice: "keep-higher" });
    onRenderCheckDialog(dialog);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("[pf2e-mobile]"));
    warn.mockRestore();
  });
});
