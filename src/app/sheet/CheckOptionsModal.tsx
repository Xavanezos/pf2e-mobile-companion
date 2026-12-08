import { useState } from "react";
import { Modal } from "./parts/Modal";
import type { CheckRowView } from "../../foundry/actor/rolls";
import type { CheckOptions, CustomModifierInput } from "../../foundry/actor/checkDialog";

const sign = (n: number) => `${n >= 0 ? "+" : ""}${n}`;

const MOD_TYPES = ["untyped", "circumstance", "status", "item"] as const;
type ModType = (typeof MOD_TYPES)[number];

/** Segmented fortune choice. "normal" is the untouched default and is kept out of
 *  the built `CheckOptions` entirely (see `buildOptions`) so PF2e's own automatic
 *  fortune/misfortune from rule elements isn't clobbered by an explicit `false`. */
type Fortune = "normal" | "keep-higher" | "keep-lower";
const FORTUNE_CHOICES: { value: Fortune; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "keep-higher", label: "Keep Higher" },
  { value: "keep-lower", label: "Keep Lower" },
];

function buildOptions(disabledSlugs: string[], enabledSlugs: string[], custom: CustomModifierInput[], fortune: Fortune): CheckOptions {
  const opts: CheckOptions = { disabledSlugs, enabledSlugs, custom };
  if (fortune !== "normal") opts.rollTwice = fortune;
  return opts;
}

/** Check modifier sheet (skills, saves, perception, initiative, strike attacks):
 *  checkbox rows with a live total, a custom-modifier mini-form and a
 *  fortune/misfortune segmented control (PF2e dialog parity). Symmetric toggling: each row's checkbox is
 *  seeded from `row.enabled` (PF2e ships some modifiers listed-but-unchecked, e.g.
 *  situational bonuses), and un-ticking an enabled row or ticking a disabled one is
 *  diffed against that original state into `disabledSlugs`/`enabledSlugs` every render
 *  — so both directions reach `checkDialog.ts`'s dialog driver, not just disabling.
 *  `computeTotal` is synchronous (a throwaway StatisticModifier over cloned modifiers),
 *  so the total is just recomputed inline on every render — no preview state needed.
 *  Source-agnostic: no Foundry imports here. */
export function CheckOptionsModal({ title, rows, initialTotal, computeTotal, onRoll, onClose }: {
  title: string;
  rows: CheckRowView[];
  initialTotal: number;
  computeTotal: (opts: CheckOptions) => number | null;
  onRoll: (opts: CheckOptions) => void;
  onClose: () => void;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(rows.map((r) => [r.slug, r.enabled])),
  );
  const [custom, setCustom] = useState<CustomModifierInput[]>([]);
  const [fortune, setFortune] = useState<Fortune>("normal");
  const [draftLabel, setDraftLabel] = useState("");
  const [draftValue, setDraftValue] = useState("");
  const [draftType, setDraftType] = useState<ModType>("untyped");

  // Only slugs whose checkbox now disagrees with the row's original PF2e state
  // need to ride along — ticking an already-enabled row is a no-op for the dialog.
  const disabledSlugs = rows.filter((r) => r.enabled && !checked[r.slug]).map((r) => r.slug);
  const enabledSlugs = rows.filter((r) => !r.enabled && checked[r.slug]).map((r) => r.slug);
  const opts = buildOptions(disabledSlugs, enabledSlugs, custom, fortune);
  const total = computeTotal(opts) ?? initialTotal;

  const toggle = (slug: string) => {
    setChecked((c) => ({ ...c, [slug]: !c[slug] }));
  };

  const addCustom = () => {
    const value = Math.trunc(Number(draftValue));
    setCustom((c) => [...c, { label: draftLabel.trim() || "Custom", value: Number.isFinite(value) ? value : 0, type: draftType }]);
    setDraftLabel("");
    setDraftValue("");
  };
  const removeCustom = (i: number) => setCustom((c) => c.filter((_, idx) => idx !== i));

  const roll = () => { onRoll(opts); onClose(); };

  return (
    <Modal title={title} onClose={onClose}>
      <div className="divide-y divide-zinc-800">
        {rows.map((m, i) => {
          const isChecked = checked[m.slug] ?? m.enabled;
          return (
            <label
              key={`${m.slug}-${i}`}
              className={`flex cursor-pointer items-center gap-2 px-1 py-2 text-sm ${isChecked ? "" : "opacity-40"}`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggle(m.slug)}
                className="h-4 w-4 shrink-0 accent-indigo-500"
              />
              <span className="min-w-0 flex-1 truncate text-zinc-300">{m.label}</span>
              <span className="font-semibold tabular-nums">{sign(m.value)}</span>
            </label>
          );
        })}
        {custom.map((c, i) => (
          <div key={i} className="flex items-center gap-2 px-1 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate text-zinc-300">{c.label}</span>
            <span className="font-semibold tabular-nums">{sign(c.value)}</span>
            <button
              onClick={() => removeCustom(i)}
              aria-label={`Remove ${c.label}`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-700"
            >
              <i className="fas fa-xmark text-xs" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <input
          type="text"
          value={draftLabel}
          onChange={(e) => setDraftLabel(e.target.value)}
          placeholder="Label"
          className="min-w-0 flex-1 rounded-md bg-zinc-800 px-2 py-1.5 text-sm text-zinc-100"
        />
        <input
          type="text"
          inputMode="numeric"
          value={draftValue}
          onChange={(e) => setDraftValue(e.target.value)}
          placeholder="0"
          className="w-16 rounded-md bg-zinc-800 px-2 py-1.5 text-center text-sm text-zinc-100"
        />
        <select
          value={draftType}
          onChange={(e) => setDraftType(e.target.value as ModType)}
          className="rounded-md bg-zinc-800 px-2 py-1.5 text-sm text-zinc-100"
        >
          {MOD_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <button onClick={addCustom} className="min-h-11 shrink-0 rounded-md bg-zinc-700 px-3 text-sm font-semibold">
          Add
        </button>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1">
        {FORTUNE_CHOICES.map((f) => (
          <button
            key={f.value}
            onClick={() => setFortune(f.value)}
            className={`min-h-11 rounded-md text-sm font-semibold ${fortune === f.value ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-300"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between border-t-2 border-zinc-700 px-1 pt-2">
        <span className="font-semibold">Total</span>
        <span className="text-lg font-bold tabular-nums">{sign(total)}</span>
      </div>
      <button onClick={roll} className="mt-3 min-h-12 w-full rounded-md bg-indigo-600 font-semibold text-white">
        Roll {sign(total)}
      </button>
    </Modal>
  );
}
