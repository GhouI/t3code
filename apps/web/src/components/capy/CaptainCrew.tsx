import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { CircleCheckIcon, CircleDashedIcon, CircleDotIcon, ShieldIcon } from "lucide-react";

import { useCaptains } from "../../capy/captains";
import { type CaptainAttention, crewStatus } from "../../capy/captains.logic";
import { compactAge } from "../../capy/compactAge";
import { cn } from "../../lib/utils";
import { CapyPaneSection } from "./panes/CapyPaneSection";

/** A crew thread's state as one glyph: blue for the user, spinning while it works. */
export function CrewStatusGlyph({ thread }: { thread: EnvironmentThreadShell }) {
  switch (crewStatus(thread)) {
    case "approval":
      return <ShieldIcon className="size-3.5 shrink-0 text-primary" />;
    case "input":
      return <CircleDotIcon className="size-3.5 shrink-0 text-primary" />;
    case "working":
      return <CircleDashedIcon className="size-3.5 shrink-0 animate-spin text-warning" />;
    case "done":
      return <CircleCheckIcon className="size-3.5 shrink-0 text-success" />;
    case "idle":
      return <CircleDashedIcon className="size-3.5 shrink-0 text-muted-foreground" />;
  }
}

/**
 * The blue line a Captain shows while it or its crew waits on the user. Shells carry no request
 * text, so a crew request names the crew thread.
 */
export function useCaptainAttentionLabel(
  attention: CaptainAttention<EnvironmentThreadShell> | null,
): string | null {
  const gt = useGT();
  if (attention === null) return null;
  if (attention.own)
    return attention.kind === "approval" ? gt`Needs your approval` : gt`Needs your input`;
  const title = attention.thread.title;
  return attention.kind === "approval"
    ? gt`Approve: ${{ title }}`
    : gt`Needs your input: ${{ title }}`;
}

function useStatusLabel() {
  const gt = useGT();
  return (thread: EnvironmentThreadShell) => {
    switch (crewStatus(thread)) {
      case "approval":
        return gt`Needs approval`;
      case "input":
        return gt`Needs input`;
      case "working":
        return gt`Working`;
      case "done":
        return gt`Done`;
      case "idle":
        return gt`Not started`;
    }
  };
}

/** The Captain's crew in its Overview: each thread it launched, with its state and age. */
export function CaptainCrewSection({ threadRef }: { threadRef: ScopedThreadRef }) {
  const navigate = useNavigate();
  const statusLabel = useStatusLabel();
  const captain = useCaptains().find((entry) => entry.key === scopedThreadKey(threadRef));
  if (!captain?.shell) return null;
  const { crew } = captain;
  return (
    <CapyPaneSection title={<T>Crew</T>} count={crew.length}>
      {crew.length === 0 ? (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          <T>Threads this Captain launches show up here with their progress.</T>
        </p>
      ) : (
        crew.map((thread) => {
          const status = crewStatus(thread);
          const waiting = status === "approval" || status === "input";
          return (
            <button
              key={thread.id}
              type="button"
              onClick={() =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: { environmentId: thread.environmentId, threadId: thread.id },
                })
              }
              className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-ui outline-none hover:bg-secondary focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <CrewStatusGlyph thread={thread} />
              <span className="min-w-0 flex-1 truncate text-foreground">{thread.title}</span>
              <span
                className={cn(
                  "shrink-0 text-xs",
                  waiting ? "text-primary" : "text-muted-foreground",
                )}
              >
                {statusLabel(thread)}
              </span>
              <span className="w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {compactAge(thread.updatedAt)}
              </span>
            </button>
          );
        })
      )}
    </CapyPaneSection>
  );
}
