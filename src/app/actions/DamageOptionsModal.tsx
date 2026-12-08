import { useEffect, useMemo, useState } from "react";
import { Modal } from "../sheet/parts/Modal";
import { useDialogSession } from "./useDialogSession";
import type { DamageRowView, DamageSession, DamageSessionView } from "../../foundry/actor/dialogSession";

const MOD_TYPES = ["untyped", "circumstance", "status", "item"] as const;
const DIE_FACES = ["d4", "d6", "d8", "d10", "d12"] as const;

function Row({ row, onToggle }: { row: DamageRowView; onToggle: (row: DamageRowView, on: boolean) => void }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 px-1 py-2 text-sm ${row.enabled ? "" : "opacity-40"}`}>
      <input
        type="checkbox"
        checked={row.enabled}
        onChange={(e) => onToggle(row, e.target.checked)}
        className="h-4 w-4 shrink-0 accent-indigo-500"
      />
      <span className="min-w-0 flex-1 truncate text-zinc-300">{row.label}</span>
      {row.detail && <span className="shrink-0 text-xs text-zinc-500">{row.detail}</span>}
      <span className="shrink-0 font-semibold tabular-nums">{row.value}</span>
    </label>
  );
}

const field = "rounded-md bg-zinc-800 px-2 py-1.5 text-sm text-zinc-100";

/** Damage roll sheet (strikes, attack cards, spells). Opening it starts the damage roll
 *  with PF2e's damage dialog hidden behind it: the sheet lists that dialog's dice and
 *  modifiers — contextual ones included — lets the player switch them on or off, add a
 *  modifier or extra dice, and shows the resulting formula. Closing without rolling
 *  cancels the roll. */
export function DamageOptionsModal({ title, start, onClose }: {
  title: string;
  start: () => Promise<DamageSession | null>;
  onClose: () => void;
}) {
  const session = useDialogSession(start, onClose);
  const [view, setView] = useState<DamageSessionView | null>(null);
  const choices = useMemo(() => session?.choices() ?? null, [session]);
  const [adding, setAdding] = useState<"modifier" | "dice">("modifier");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [modType, setModType] = useState<(typeof MOD_TYPES)[number]>("untyped");
  const [faces, setFaces] = useState<(typeof DIE_FACES)[number]>("d6");
  const [damageType, setDamageType] = useState<string | null>(null);
  const [category, setCategory] = useState("");

  const refresh = () => void session?.view().then(setView);
  useEffect(refresh, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!session || !view || !choices) {
    return (
      <Modal title={title} onClose={onClose}>
        <div className="text-sm text-zinc-500">Preparing the roll…</div>
      </Modal>
    );
  }

  const type = damageType ?? choices.defaultDamageType;
  const n = Math.trunc(Number(amount));
  const amountOk = amount.trim() !== "" && Number.isFinite(n) && (adding === "dice" ? n >= 1 : n !== 0);

  const toggle = (row: DamageRowView, on: boolean) => {
    session.setEnabled(row, on);
    refresh();
  };
  const add = () => {
    if (!amountOk) return;
    if (adding === "modifier") session.addModifier({ label: label.trim(), value: n, type: modType, damageType: type, category });
    else session.addDice({ label: label.trim(), count: n, faces, damageType: type, category });
    setLabel("");
    setAmount("");
    refresh();
  };
  const roll = () => { session.roll(); onClose(); };

  return (
    <Modal title={view.critical ? `${title} (Critical)` : title} onClose={onClose}>
      <div className="mb-1 text-xs text-zinc-500">Base damage: {view.base}</div>

      {view.dice.length > 0 && (
        <>
          <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Dice</div>
          <div className="divide-y divide-zinc-800">
            {view.dice.map((r) => <Row key={`d${r.index}`} row={r} onToggle={toggle} />)}
          </div>
        </>
      )}
      <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Modifiers</div>
      {view.modifiers.length === 0 ? (
        <div className="px-1 py-2 text-sm text-zinc-500">None.</div>
      ) : (
        <div className="divide-y divide-zinc-800">
          {view.modifiers.map((r) => <Row key={`m${r.index}`} row={r} onToggle={toggle} />)}
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-1">
        {(["modifier", "dice"] as const).map((k) => (
          <button
            key={k}
            onClick={() => { setAdding(k); setAmount(""); }}
            className={`min-h-9 rounded-md text-sm font-semibold ${adding === k ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-300"}`}
          >
            {k === "modifier" ? "Add modifier" : "Add dice"}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" className={`min-w-0 flex-1 ${field}`} />
        <input
          type="text"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={adding === "dice" ? "1" : "+1"}
          aria-label={adding === "dice" ? "Number of dice" : "Modifier value"}
          className={`w-14 text-center ${field}`}
        />
        {adding === "modifier" ? (
          <select value={modType} onChange={(e) => setModType(e.target.value as typeof modType)} aria-label="Modifier type" className={field}>
            {MOD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        ) : (
          <select value={faces} onChange={(e) => setFaces(e.target.value as typeof faces)} aria-label="Die size" className={field}>
            {DIE_FACES.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <select
          value={type}
          onChange={(e) => setDamageType(e.target.value)}
          disabled={category === "precision"}
          aria-label="Damage type"
          className={`min-w-0 flex-1 ${field}`}
        >
          {choices.damageTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Damage category" className={`min-w-0 flex-1 ${field}`}>
          {choices.categories.map((c) => <option key={c.value} value={c.value}>{c.label || "Normal"}</option>)}
        </select>
        <button
          onClick={add}
          disabled={!amountOk}
          className={`min-h-11 shrink-0 rounded-md px-3 text-sm font-semibold ${amountOk ? "bg-zinc-700 text-zinc-100" : "bg-zinc-800 text-zinc-500"}`}
        >
          Add
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t-2 border-zinc-700 px-1 pt-2">
        <span className="font-semibold">Damage</span>
        <span className="text-right text-base font-bold">{view.formula}</span>
      </div>
      <button onClick={roll} className="mt-3 min-h-12 w-full rounded-md bg-indigo-600 font-semibold text-white">
        Roll {view.formula}
      </button>
    </Modal>
  );
}
