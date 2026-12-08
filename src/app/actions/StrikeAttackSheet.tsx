import { Modal } from "../sheet/parts/Modal";
import { CheckOptionsModal } from "../sheet/CheckOptionsModal";
import { useDialogSession } from "./useDialogSession";
import type { CheckSession } from "../../foundry/actor/dialogSession";

/** Attack roll sheet. Opening it starts the strike with PF2e's modifier dialog hidden
 *  behind it, so the rows are the dialog's own — target- and MAP-dependent modifiers
 *  included, each in its real on/off state — with the same toggles, custom modifiers
 *  and fortune choice as the skill sheet. Closing without rolling cancels the roll. */
export function StrikeAttackSheet({ title, start, onClose }: {
  title: string;
  start: () => Promise<CheckSession | null>;
  onClose: () => void;
}) {
  const session = useDialogSession(start, onClose);
  if (!session) {
    return (
      <Modal title={title} onClose={onClose}>
        <div className="text-sm text-zinc-500">Preparing the roll…</div>
      </Modal>
    );
  }
  return (
    <CheckOptionsModal
      title={title}
      rows={session.rows}
      initialTotal={session.total({})}
      computeTotal={(opts) => session.total(opts)}
      onRoll={(opts) => session.roll(opts)}
      onClose={onClose}
    />
  );
}
