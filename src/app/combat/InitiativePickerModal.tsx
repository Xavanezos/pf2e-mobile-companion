import { useState } from "react";
import { Modal } from "../sheet/parts/Modal";
import { CheckOptionsModal } from "../sheet/CheckOptionsModal";
import { initiativeOptions } from "../../foundry/actor/view";
import { rollInitiativeWith } from "../../foundry/combat/actions";
import { readCheckRows, previewCheckTotal } from "../../foundry/actor/rolls";
import type { RollTarget } from "../../foundry/actor/rolls";
import type { CharacterLike, InitiativeOption } from "../../foundry/actor/types";

/** Read the live actor's initiative statistic options (Perception + every skill,
 *  reusing the sheet's builder) and the current default. Lazy live read by id,
 *  same pattern as `DetailModal`. */
function readPicker(actorId: string): { options: InitiativeOption[]; current: string } | null {
  const actor = (game as any)?.actors?.get(actorId);
  if (!actor) return null;
  return {
    options: initiativeOptions(actor as CharacterLike),
    current: actor.system?.initiative?.statistic ?? "perception",
  };
}

/** Tap "Roll Initiative" → choose which statistic to roll → the modifier options
 *  sheet (Task 9's `CheckOptionsModal`), same two-step flow as a strike/skill roll.
 *  Step 1 only stores the chosen statistic (`chosen`); it no longer rolls directly.
 *  Step 2 reads that *chosen statistic's* live check rows (its own skill/perception
 *  modifiers — initiative-only modifiers aren't in that list, but still apply once
 *  the real roll happens, since PF2e's initiative check carries them regardless of
 *  what the dialog display shows) and lets the player toggle/add modifiers or force
 *  fortune/misfortune, then hands the built `CheckOptions` to `rollInitiativeWith`
 *  (Task 10), which sets `system.initiative.statistic` and either takes the fast
 *  `skipDialog: true` path (no options) or forces PF2e's dialog headlessly (options
 *  present) — same dialog-parity mechanism as every other check in the app.
 *  `combatantId` is null when the character isn't in the encounter yet —
 *  `rollInitiativeWith` auto-creates the combatant (Task 4). The PF2e check card
 *  posts to the chat feed; the modal closes once the roll fires. */
export function InitiativePickerModal({ actorId, combatantId, onClose }: {
  actorId: string;
  combatantId: string | null;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<InitiativeOption | null>(null);

  if (chosen) {
    const target: RollTarget = chosen.value === "perception" ? { kind: "perception" } : { kind: "skill", slug: chosen.value };
    const rows = readCheckRows(actorId, target);
    return (
      <CheckOptionsModal
        title={`Initiative: ${chosen.label}`}
        rows={rows}
        initialTotal={rows.filter((r) => r.enabled).reduce((s, r) => s + r.value, 0)}
        computeTotal={(opts) => previewCheckTotal(actorId, target, opts)}
        onRoll={(opts) => void rollInitiativeWith(actorId, combatantId, chosen.value, opts)}
        onClose={onClose}
      />
    );
  }

  const picker = readPicker(actorId);
  if (!picker) {
    return (
      <Modal title="Roll Initiative" onClose={onClose}>
        <div className="text-sm text-zinc-500">Character unavailable.</div>
      </Modal>
    );
  }
  return (
    <Modal title="Roll Initiative" onClose={onClose}>
      <div className="mb-2 text-xs text-zinc-400">Choose a statistic to roll for initiative.</div>
      <div className="flex flex-col gap-1.5">
        {picker.options.map((o) => {
          const isDefault = o.value === picker.current;
          return (
            <button
              key={o.value}
              onClick={() => setChosen(o)}
              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                isDefault ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-100"
              }`}
            >
              <span>{o.label}</span>
              {isDefault && <span className="text-[10px] uppercase tracking-wide text-indigo-100">Default</span>}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
