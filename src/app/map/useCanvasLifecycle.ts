import { useEffect } from "react";
import { resumeCanvas, pauseCanvas, ensureSceneViewed, focusOwnToken } from "../../foundry/canvas/lifecycle";

/** Map-tab canvas lifecycle. TabContent mounts/unmounts MapTab on tab change, so
 *  this runs once per visit: on mount make sure the right scene is viewed, resume
 *  the render loop, and home the view on the character's token; on unmount pause
 *  it (and hide the board). */
export function useCanvasLifecycle(actorId: string | null): void {
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await ensureSceneViewed();
      if (cancelled) return;
      resumeCanvas();
      focusOwnToken(actorId);
    })();
    return () => {
      cancelled = true;
      pauseCanvas();
    };
    // Mount-only on purpose: switching characters mid-visit shouldn't re-home the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
