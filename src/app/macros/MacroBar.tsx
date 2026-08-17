import type { HotbarView } from "../../foundry/macros/types";

/** The pinned macro strip on the Map tab: a horizontal scroll of the player's
 *  hotbar macros (icon + tiny name); tapping runs the macro, and the trailing
 *  "+" opens the macro picker. An empty hotbar keeps the "+" so players can fill
 *  the bar without the desktop client. Pinned (`shrink-0`) so it never scrolls
 *  away. */
export function MacroBar({ macros, onRun, onAdd }: {
  macros: HotbarView;
  onRun: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-zinc-800 bg-zinc-950 px-2 py-2">
      {macros.length === 0 && (
        <span className="flex-1 text-center text-xs text-zinc-500">No macros on your hotbar yet.</span>
      )}
      {macros.map((m) => (
        <button
          key={m.slot}
          onClick={() => onRun(m.id)}
          disabled={!m.canExecute}
          title={m.name}
          className={`flex w-16 shrink-0 flex-col items-center gap-1 ${m.canExecute ? "" : "opacity-40"}`}
        >
          <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg bg-zinc-800 ring-1 ring-zinc-700">
            {m.img ? (
              <img src={m.img} alt="" className="h-full w-full object-cover" />
            ) : (
              <i className="fas fa-scroll text-zinc-400" aria-hidden="true" />
            )}
          </span>
          <span className="w-full truncate text-center text-[10px] leading-tight text-zinc-400">
            {m.name}
          </span>
        </button>
      ))}
      <button
        onClick={onAdd}
        title="Add macro"
        aria-label="Add macro"
        className="flex w-16 shrink-0 flex-col items-center gap-1"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-zinc-900 text-zinc-400 ring-1 ring-dashed ring-zinc-600">
          <i className="fas fa-plus" aria-hidden="true" />
        </span>
        <span className="w-full truncate text-center text-[10px] leading-tight text-zinc-500">Add</span>
      </button>
    </div>
  );
}
