import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { useRightPanelStore } from "~/rightPanelStore";

/** Opens a thread's Overview tab the first time the thread is shown; never again once closed. */
export function useOverviewByDefault(threadRef: ScopedThreadRef | null, enabled: boolean) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records a one-time panel default in the persisted panel store when a thread is first shown
  useEffect(() => {
    if (!enabled || threadRef === null) return;
    useRightPanelStore.getState().offerOverview(threadRef);
  }, [enabled, threadRef]);
}
