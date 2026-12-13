import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "../lib/storage";

/**
 * Captains are long-running lead threads. A Captain keeps the big picture for a project, splits
 * work into small tasks and hands each to a crew thread through T3 Code's own agent tools
 * (t3_thread_launch, delegate_task), then reviews the results. The server keeps each Captain's
 * name and avatar on its thread, so every device sees the same Captains.
 */
export interface CaptainProfile {
  readonly environmentId: string;
  readonly threadId: string;
  /** The draft the Captain starts from, opened until its first message creates the thread. */
  readonly draftId?: string;
  readonly name: string;
  readonly avatar: number;
  readonly createdAt: string;
}

interface PendingCaptainsState {
  /**
   * Captains the server does not know yet, keyed by scoped thread key: a new Captain whose draft
   * has no thread yet, or one this browser kept before Captains moved to the server.
   */
  readonly captains: Readonly<Record<string, CaptainProfile>>;
  readonly promote: (threadKey: string, profile: CaptainProfile) => void;
  readonly dismiss: (threadKey: string) => void;
}

// The key Captains used when only this browser kept them, so those migrate to the server.
export const usePendingCaptainsStore = create<PendingCaptainsState>()(
  persist(
    (set) => ({
      captains: {},
      promote: (threadKey, profile) =>
        set((state) => ({ captains: { ...state.captains, [threadKey]: profile } })),
      dismiss: (threadKey) =>
        set((state) => {
          if (!(threadKey in state.captains)) return state;
          const { [threadKey]: _removed, ...rest } = state.captains;
          return { captains: rest };
        }),
    }),
    {
      name: "capy:captains:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
    },
  ),
);

/** The Captain dialog: a new Captain, an existing thread promoted, or a Captain edited. */
export type CaptainDialogState =
  | { readonly mode: "new" }
  | { readonly mode: "promote" | "edit"; readonly ref: ScopedThreadRef };

export const useCaptainDialogStore = create<{ readonly dialog: CaptainDialogState | null }>()(
  () => ({ dialog: null }),
);

export function openCaptainDialog(dialog: CaptainDialogState | null) {
  useCaptainDialogStore.setState({ dialog });
}

/** Whether the sidebar's Threads list also shows the threads Captains launched. */
export const CAPTAINS_SHOW_CREW_KEY = "capy:sidebar:captains-show-crew";

export const CAPTAIN_AVATAR_COLORS: ReadonlyArray<readonly [string, string]> = [
  ["#3f9d5b", "#ffffff"],
  ["#e0a526", "#2b1d02"],
  ["#ec7a2f", "#ffffff"],
  ["#d9578f", "#ffffff"],
  ["#4f73e8", "#ffffff"],
  ["#8b5cf6", "#ffffff"],
  ["#1f9e9a", "#ffffff"],
  ["#d94a42", "#ffffff"],
];

export const CAPTAIN_NAME_SUGGESTIONS = [
  "Miku",
  "Rin",
  "Len",
  "Luka",
  "Kaito",
  "Meiko",
  "Gumi",
  "Ia",
];

/** The standing brief a new Captain's first message starts with. */
export function captainBrief(name: string): string {
  return [
    `You are ${name}, a Captain: the long-running lead agent for this project.`,
    "Keep the big picture. Break work into small, reviewable tasks and hand each one to a crew thread with t3_thread_launch (use delegate_task only for quick side questions). Every thread you launch joins your crew.",
    "Track every crew thread you start, review what comes back, open one pull request per small change, and report progress here in short updates.",
    "",
    "First assignment: ",
  ].join("\n");
}
