import { useEffect, useMemo, useState } from "react";
import { Modal } from "../sheet/parts/Modal";
import { listMacroLibrary, addMacroToHotbar, removeMacroFromHotbar } from "../../foundry/macros/library";
import type { MacroLibrary, MacroPickEntry } from "../../foundry/macros/library";
import type { HotbarView } from "../../foundry/macros/types";

function MacroIcon({ img }: { img: string | null }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-zinc-800 ring-1 ring-zinc-700">
      {img ? (
        <img src={img} alt="" className="h-full w-full object-cover" />
      ) : (
        <i className="fas fa-scroll text-zinc-400" aria-hidden="true" />
      )}
    </span>
  );
}

/** The macro browser behind the bar's "+": what's on the bar now (with remove),
 *  then every macro the player could add — world macros and each visible macro
 *  compendium. Tapping an entry assigns it to the first free hotbar slot; the
 *  `updateUser` hook refreshes the bar (and the `bar` prop) live. Busy-guarded so
 *  a double-tap can't import twice. */
export function MacroPickerModal({ bar, onClose }: { bar: HotbarView; onClose: () => void }) {
  const [library, setLibrary] = useState<MacroLibrary | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listMacroLibrary().then((lib) => {
      if (!cancelled) setLibrary(lib);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const q = filter.trim().toLowerCase();
  const matches = (e: MacroPickEntry) => !q || e.name.toLowerCase().includes(q);
  const sections = useMemo(() => {
    if (!library) return [];
    const all = [{ label: "World Macros", entries: library.world }, ...library.packs];
    return all
      .map((s) => ({ label: s.label, entries: s.entries.filter(matches) }))
      .filter((s) => s.entries.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, q]);

  const add = async (uuid: string) => {
    if (busy) return;
    setBusy(true);
    const ok = await addMacroToHotbar(uuid);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal title="Add Macro" onClose={onClose}>
      {bar.length > 0 && (
        <div className="mb-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">On your bar</div>
          <div className="flex flex-col gap-1">
            {bar.map((m) => (
              <div key={m.slot} className="flex items-center gap-2 rounded-lg bg-zinc-800/60 px-2 py-1.5">
                <MacroIcon img={m.img} />
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">{m.name}</span>
                <button
                  onClick={() => void removeMacroFromHotbar(m.slot)}
                  aria-label={`Remove ${m.name}`}
                  className="flex h-8 w-8 items-center justify-center text-zinc-500"
                >
                  <i className="fas fa-xmark" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <input
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Search macros…"
        className="mb-3 w-full rounded-lg bg-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none ring-1 ring-zinc-700 focus:ring-indigo-500"
      />

      {!library ? (
        <div className="py-4 text-center text-sm text-zinc-500">Loading macros…</div>
      ) : sections.length === 0 ? (
        <div className="py-4 text-center text-sm text-zinc-500">
          {q ? "No macros match your search." : "No macros available to add."}
        </div>
      ) : (
        sections.map((s) => (
          <div key={s.label} className="mb-3">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">{s.label}</div>
            <div className="flex flex-col gap-1">
              {s.entries.map((e) => (
                <button
                  key={e.uuid}
                  onClick={() => void add(e.uuid)}
                  disabled={busy}
                  className={`flex items-center gap-2 rounded-lg bg-zinc-800 px-2 py-1.5 text-left ${busy ? "opacity-50" : ""}`}
                >
                  <MacroIcon img={e.img} />
                  <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">{e.name}</span>
                  <i className="fas fa-plus text-xs text-zinc-500" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </Modal>
  );
}
