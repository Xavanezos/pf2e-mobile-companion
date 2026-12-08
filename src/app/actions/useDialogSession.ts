import { useEffect, useState } from "react";

/** Open a PF2e roll-dialog session for the lifetime of a sheet: `start` runs once on
 *  mount; unmounting cancels the session (a no-op once it has rolled). `onUnavailable`
 *  fires when the roll ends without a dialog, so the sheet can close itself. */
export function useDialogSession<S extends { cancel(): void }>(
  start: () => Promise<S | null>,
  onUnavailable: () => void,
): S | null {
  const [session, setSession] = useState<S | null>(null);
  useEffect(() => {
    let alive = true;
    let opened: S | null = null;
    void start().then((s) => {
      opened = s;
      if (!alive) return s?.cancel();
      if (s) setSession(s);
      else onUnavailable();
    });
    return () => {
      alive = false;
      opened?.cancel();
    };
    // Runs once per sheet: the roll is started exactly when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return session;
}
