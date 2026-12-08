import type { ToggleView } from "../../foundry/actor/types";

/** Pinned strip of roll-option toggles (Rage / Panache / stance …). Each is a
 *  `<label>`+`<input type=checkbox>` — NOT a bordered `<button>` (Tailwind-v4 reset).
 *  A toggle with suboptions gets a select, like the sheet; it's disabled when there
 *  is only one choice. `alwaysActive` toggles arrive checked + disabled. Renders
 *  nothing when empty. */
export function ToggleBar({ toggles, onToggle }: {
  toggles: ToggleView[];
  onToggle: (toggle: ToggleView, value: boolean, suboption: string | null) => void;
}) {
  if (toggles.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 border-b border-zinc-800 bg-zinc-950 px-3 py-2">
      {toggles.map((t) => {
        const selected = t.suboptions.find((s) => s.selected)?.value ?? t.suboptions[0]?.value ?? null;
        return (
          <label
            key={`${t.domain}:${t.option}:${t.itemId}`}
            className={`flex items-center gap-1.5 rounded-md bg-zinc-800 px-2 py-1 text-xs font-medium ${t.enabled ? "cursor-pointer text-zinc-100" : "cursor-not-allowed text-zinc-500"}`}
          >
            <input
              type="checkbox"
              checked={t.checked}
              disabled={!t.enabled}
              onChange={(e) => onToggle(t, e.target.checked, selected)}
              className="h-3.5 w-3.5 accent-indigo-500"
            />
            <span>{t.label}</span>
            {t.suboptions.length > 0 && (
              <select
                value={selected ?? ""}
                disabled={t.suboptions.length === 1}
                onChange={(e) => onToggle(t, t.checked, e.target.value)}
                className="max-w-40 rounded bg-zinc-700 px-1 py-0.5 text-xs text-zinc-100"
              >
                {t.suboptions.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            )}
          </label>
        );
      })}
    </div>
  );
}
