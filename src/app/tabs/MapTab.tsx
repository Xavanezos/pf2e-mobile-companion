import { useCallback, useState } from "react";
import { useAppStore } from "../store";
import { useHotbar } from "../macros/useHotbar";
import { MacroBar } from "../macros/MacroBar";
import { MacroPickerModal } from "../macros/MacroPickerModal";
import { CanvasMap } from "../map/CanvasMap";
import { executeMacro } from "../../foundry/macros/hotbar";
import { isCanvasReady } from "../../foundry/canvas/lifecycle";
import { useFoundryHook } from "../useFoundryHook";

/** The Map tab: the Foundry canvas fills the `flex-1` area; the macro bar stays
 *  pinned at the bottom, with a "+" that opens the macro picker. Waits for
 *  canvasReady on a fresh login. */
export function MapTab() {
  const actorId = useAppStore((s) => s.actorId);
  const macros = useHotbar();
  const [ready, setReady] = useState(isCanvasReady());
  const [showPicker, setShowPicker] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  useFoundryHook("canvasReady", onReady);
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-hidden">
        {ready ? <CanvasMap /> : (
          <div className="flex h-full items-center justify-center text-sm text-zinc-500">Loading map…</div>
        )}
      </div>
      {macros && (
        <MacroBar
          macros={macros}
          onRun={(id) => void executeMacro(id, actorId)}
          onAdd={() => setShowPicker(true)}
        />
      )}
      {showPicker && macros && <MacroPickerModal bar={macros} onClose={() => setShowPicker(false)} />}
    </div>
  );
}
