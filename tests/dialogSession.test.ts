import { describe, it, expect, beforeEach } from "vitest";
import {
  captureDialog, onRenderDialog, CheckSession, DamageSession, damageFormulaText,
} from "../src/foundry/actor/dialogSession";

function stubGlobals() {
  const toasts: string[] = [];
  class Modifier {
    slug: string; label: string; modifier: number; type: string; ignored = false; enabled = true;
    constructor(o: { slug: string; label: string; modifier: number; type: string }) {
      this.slug = o.slug; this.label = o.label; this.modifier = o.modifier; this.type = o.type;
    }
  }
  (globalThis as any).game = { pf2e: { Modifier } };
  (globalThis as any).ui = { notifications: { error: (m: string) => toasts.push(m) } };
  return { toasts };
}

function fakeElement() {
  const calls = { hidden: 0 };
  return { calls, element: { hide: () => { calls.hidden++; } } };
}

describe("captureDialog", () => {
  beforeEach(() => { stubGlobals(); });

  it("hands over the dialog the forced roll renders, hidden", async () => {
    const { calls, element } = fakeElement();
    const app = { element };
    const got = await captureDialog("check", () => {
      onRenderDialog("check", app);
      return new Promise(() => {});
    });
    expect(got).toBe(app);
    expect(calls.hidden).toBe(1);
  });

  it("re-hides a captured dialog every time PF2e re-renders it", async () => {
    const { calls, element } = fakeElement();
    const app = { element };
    await captureDialog("damage", () => { onRenderDialog("damage", app); return new Promise(() => {}); });
    expect(onRenderDialog("damage", app)).toBe(true);
    expect(calls.hidden).toBe(2);
  });

  it("leaves dialogs alone when nothing is waiting or the kind differs", async () => {
    const { calls, element } = fakeElement();
    expect(onRenderDialog("check", { element })).toBe(false);
    const pending = captureDialog("damage", () => {
      expect(onRenderDialog("check", { element })).toBe(false);
      return Promise.resolve(null);
    });
    expect(await pending).toBeNull();
    expect(calls.hidden).toBe(0);
  });

  it("hands overlapping rolls their dialogs in order, hiding both", async () => {
    const a = fakeElement();
    const b = fakeElement();
    const first = captureDialog("check", () => new Promise(() => {}));
    const second = captureDialog("check", () => new Promise(() => {}));
    onRenderDialog("check", { element: a.element });
    onRenderDialog("check", { element: b.element });
    expect((await first).element).toBe(a.element);
    expect((await second).element).toBe(b.element);
    expect(a.calls.hidden + b.calls.hidden).toBe(2);
  });

  it("resolves null when the roll ends without opening its dialog", async () => {
    expect(await captureDialog("check", () => Promise.resolve(null))).toBeNull();
    const { element } = fakeElement();
    expect(onRenderDialog("check", { element })).toBe(false); // the waiter was cleared
  });

  it("resolves null and toasts when the roll throws", async () => {
    const { toasts } = stubGlobals();
    expect(await captureDialog("check", () => Promise.reject(new Error("boom")))).toBeNull();
    expect(toasts).toHaveLength(1);
  });
});

/** A CheckModifier stand-in with PF2e's semantics: totals the enabled modifiers,
 *  where enabled is just "not ignored" (no stacking needed for these tests). */
function fakeCheck(mods: Array<{ slug: string; label: string; modifier: number; ignored?: boolean; hideIfDisabled?: boolean }>) {
  const list = mods.map((m) => ({ ...m, ignored: !!m.ignored, enabled: !m.ignored }));
  const check = {
    totalModifier: 0,
    get modifiers() { return [...list]; },
    push(m: any) { list.push(m); this.calculateTotal(); return list.length; },
    delete(m: any) { const i = list.indexOf(m); if (i >= 0) list.splice(i, 1); this.calculateTotal(); return i >= 0; },
    calculateTotal() {
      for (const m of list) m.enabled = !m.ignored;
      this.totalModifier = list.filter((m) => m.enabled).reduce((t, m) => t + m.modifier, 0);
    },
  };
  check.calculateTotal();
  return check;
}

function fakeCheckApp(check: ReturnType<typeof fakeCheck>) {
  const log: string[] = [];
  const app: any = {
    check,
    context: { rollTwice: false as any },
    isResolved: false,
    element: { hide: () => {} },
    resolve: (v: boolean) => log.push(`resolve:${v}`),
    close: () => { log.push("close"); },
  };
  return { app, log };
}

describe("CheckSession", () => {
  beforeEach(() => { stubGlobals(); });

  const mods = () => fakeCheck([
    { slug: "str", label: "Strength", modifier: 4 },
    { slug: "proficiency", label: "Expert", modifier: 5 },
    { slug: "double-slice", label: "Double Slice", modifier: -2, ignored: true },
    { slug: "hidden-rune", label: "Hidden", modifier: 1, ignored: true, hideIfDisabled: true },
    { slug: "multiple-attack-penalty", label: "Multiple Attack Penalty", modifier: -5 },
  ]);

  it("lists the dialog's own rows with their real enabled state, minus hidden disabled ones", () => {
    const { app } = fakeCheckApp(mods());
    const s = new CheckSession(app);
    expect(s.rows).toEqual([
      { slug: "str", label: "Strength", value: 4, enabled: true },
      { slug: "proficiency", label: "Expert", value: 5, enabled: true },
      { slug: "double-slice", label: "Double Slice", value: -2, enabled: false },
      { slug: "multiple-attack-penalty", label: "Multiple Attack Penalty", value: -5, enabled: true },
    ]);
  });

  it("totals the options from the captured state each time, so changes don't accumulate", () => {
    const { app } = fakeCheckApp(mods());
    const s = new CheckSession(app);
    expect(s.total({})).toBe(4);
    expect(s.total({ disabledSlugs: ["multiple-attack-penalty"] })).toBe(9);
    expect(s.total({ enabledSlugs: ["double-slice"] })).toBe(2);
    const custom = [{ label: "Aid", value: 2, type: "circumstance" }];
    expect(s.total({ custom })).toBe(6);
    expect(s.total({ custom })).toBe(6);
    expect(s.total({})).toBe(4);
  });

  it("rolls with the options applied and the fortune choice set", () => {
    const check = mods();
    const { app, log } = fakeCheckApp(check);
    const s = new CheckSession(app);
    s.roll({ disabledSlugs: ["str"], rollTwice: "keep-higher" });
    expect(check.totalModifier).toBe(0);
    expect(app.context.rollTwice).toBe("keep-higher");
    expect(app.isResolved).toBe(true);
    expect(log).toEqual(["resolve:true", "close"]);
  });

  it("leaves PF2e's own fortune alone when the choice is Normal", () => {
    const { app } = fakeCheckApp(mods());
    app.context.rollTwice = "keep-lower";
    new CheckSession(app).roll({});
    expect(app.context.rollTwice).toBe("keep-lower");
  });

  it("cancels by closing the dialog (PF2e resolves it as not rolled), once", () => {
    const { app, log } = fakeCheckApp(mods());
    const s = new CheckSession(app);
    s.cancel();
    s.cancel();
    expect(log).toEqual(["close"]);
  });

  it("cancel after a roll is a no-op", () => {
    const { app, log } = fakeCheckApp(mods());
    const s = new CheckSession(app);
    s.roll({});
    s.cancel();
    expect(log).toEqual(["resolve:true", "close"]);
  });
});

/** Records how the session drives PF2e's damage dialog controls (the template's
 *  inputs/buttons), keyed by selector. */
function fakeDamageDom() {
  const clicks: Array<{ selector: string; checked?: boolean }> = [];
  const values: Record<string, string> = {};
  const inputs = new Map<string, any>();
  const control = (selector: string) => {
    if (!inputs.has(selector)) {
      const el: any = {
        checked: true,
        value: "",
        click() {
          if ("checked" in el && selector.startsWith("input[")) el.checked = !el.checked;
          clicks.push({ selector, checked: selector.startsWith("input[") ? el.checked : undefined });
        },
      };
      Object.defineProperty(el, "value", {
        get: () => values[selector] ?? "",
        set: (v: string) => { values[selector] = v; },
      });
      inputs.set(selector, el);
    }
    return inputs.get(selector);
  };
  const options: Record<string, Array<{ value: string; textContent: string }>> = {
    "select.add-modifier-damage-type option": [{ value: "acid", textContent: "Acid" }, { value: "slashing", textContent: "Slashing" }],
    "select.add-modifier-category option": [{ value: "", textContent: "" }, { value: "precision", textContent: "Precision" }],
  };
  const root = {
    querySelector: (sel: string) => control(sel),
    querySelectorAll: (sel: string) => options[sel] ?? [],
  };
  return { root, clicks, values };
}

function fakeDamageApp(dom: ReturnType<typeof fakeDamageDom>, data: any) {
  const log: string[] = [];
  const app: any = {
    element: Object.assign([dom.root], { hide: () => {} }),
    baseDamageType: "slashing",
    isRolled: false,
    getData: async () => data,
    close: () => { log.push(`close:${app.isRolled}`); },
  };
  return { app, log };
}

describe("DamageSession", () => {
  beforeEach(() => { stubGlobals(); });

  const data = {
    isCritical: false,
    formula: '<span class="slashing damage instance color">1d8 + 4 <i class="fa-solid fa-axe icon"></i></span>',
    baseFormula: '<span class="slashing damage instance color" data-tooltip="Slashing">1d8 <i class="fa-solid fa-axe icon"></i></span>',
    modifiers: [
      { idx: 0, label: "Strength", modifier: 4, enabled: true, hideIfDisabled: false, typeLabel: null },
      { idx: 1, label: "Forceful", modifier: 1, enabled: false, hideIfDisabled: true, typeLabel: null },
      { idx: 2, label: "Hunt Prey", modifier: -1, enabled: false, hideIfDisabled: false, typeLabel: "Precision" },
    ],
    dice: [{ idx: 0, label: "Flaming", diceLabel: "1d6", enabled: true, hideIfDisabled: false, typeLabel: "Fire" }],
    overrides: [{ idx: 1, label: "Fatal", diceLabel: "d12", enabled: false, hideIfDisabled: false, typeLabel: null }],
  };

  it("maps the dialog's data into rows, a readable formula, and the base damage", async () => {
    const dom = fakeDamageDom();
    const { app } = fakeDamageApp(dom, data);
    const view = await new DamageSession(app).view();
    expect(view.formula).toBe("1d8 + 4 slashing");
    expect(view.base).toBe("1d8 slashing");
    expect(view.critical).toBe(false);
    expect(view.dice).toEqual([
      { kind: "dice", index: 1, label: "Fatal", value: "d12", detail: null, enabled: false },
      { kind: "dice", index: 0, label: "Flaming", value: "1d6", detail: "Fire", enabled: true },
    ]);
    expect(view.modifiers).toEqual([
      { kind: "modifier", index: 0, label: "Strength", value: "+4", detail: null, enabled: true },
      { kind: "modifier", index: 2, label: "Hunt Prey", value: "-1", detail: "Precision", enabled: false },
    ]);
  });

  it("toggles a row through PF2e's own checkbox so its stacking rules apply", () => {
    const dom = fakeDamageDom();
    const { app } = fakeDamageApp(dom, data);
    const s = new DamageSession(app);
    s.setEnabled({ kind: "modifier", index: 2, label: "", value: "", detail: null, enabled: false }, true);
    s.setEnabled({ kind: "dice", index: 0, label: "", value: "", detail: null, enabled: true }, false);
    expect(dom.clicks).toEqual([
      { selector: 'input[data-modifier-index="2"]', checked: true },
      { selector: 'input[data-dice-index="0"]', checked: false },
    ]);
  });

  it("adds a custom modifier by filling and submitting the dialog's add-modifier row", () => {
    const dom = fakeDamageDom();
    const { app } = fakeDamageApp(dom, data);
    new DamageSession(app).addModifier({ label: "Personal Antithesis", value: 3, type: "untyped", damageType: "slashing", category: "" });
    expect(dom.values).toMatchObject({
      ".add-modifier-panel .add-modifier-name": "Personal Antithesis",
      ".add-modifier-panel .add-modifier-value": "3",
      ".add-modifier-panel .add-modifier-type": "untyped",
      ".add-modifier-panel .add-modifier-damage-type": "slashing",
      ".add-modifier-panel .add-modifier-category": "",
    });
    expect(dom.clicks.at(-1)).toEqual({ selector: ".add-modifier-panel button.add-modifier", checked: undefined });
  });

  it("adds custom dice the same way, leaving the type empty for precision dice", () => {
    const dom = fakeDamageDom();
    const { app } = fakeDamageApp(dom, data);
    new DamageSession(app).addDice({ label: "Sneak", count: 1, faces: "d6", damageType: "slashing", category: "precision" });
    expect(dom.values).toMatchObject({
      ".add-dice-panel .add-dice-name": "Sneak",
      ".add-dice-panel .add-dice-count": "1",
      ".add-dice-panel .add-dice-faces": "d6",
      ".add-dice-panel .add-dice-category": "precision",
      ".add-dice-panel .add-dice-type": "",
    });
    expect(dom.clicks.at(-1)).toEqual({ selector: ".add-dice-panel button.add-dice", checked: undefined });
  });

  it("offers the dialog's damage types and categories, defaulting to the base type", () => {
    const dom = fakeDamageDom();
    const { app } = fakeDamageApp(dom, data);
    expect(new DamageSession(app).choices()).toEqual({
      damageTypes: [{ value: "acid", label: "Acid" }, { value: "slashing", label: "Slashing" }],
      categories: [{ value: "", label: "" }, { value: "precision", label: "Precision" }],
      defaultDamageType: "slashing",
    });
  });

  it("rolls by marking the dialog rolled before closing it; cancel just closes, once", () => {
    const dom = fakeDamageDom();
    const a = fakeDamageApp(dom, data);
    new DamageSession(a.app).roll();
    expect(a.log).toEqual(["close:true"]);
    const b = fakeDamageApp(dom, data);
    const s = new DamageSession(b.app);
    s.cancel();
    s.cancel();
    expect(b.log).toEqual(["close:false"]);
  });
});

describe("damageFormulaText", () => {
  it("joins each damage instance's dice with its type", () => {
    const html =
      '<span class="slashing damage instance color">1d8 + 4 <i class="fa-solid fa-axe icon" inert=""></i></span>' +
      ' + <span class="fire damage instance color">1d6 <i class="fa-solid fa-fire icon"></i></span>';
    expect(damageFormulaText(html)).toBe("1d8 + 4 slashing + 1d6 fire");
  });

  it("falls back to the plain text when there are no instances", () => {
    expect(damageFormulaText("<b>0</b>")).toBe("0");
  });
});
