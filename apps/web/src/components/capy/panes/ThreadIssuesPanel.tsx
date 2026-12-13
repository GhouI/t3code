import type { ScopedThreadRef } from "@t3tools/contracts";
import { T } from "gt-react";
import { CircleDashedIcon } from "lucide-react";

import { useThreadShell } from "~/state/entities";

import { ThreadDetailsIssueRows } from "../../chat/ThreadDetailsIssueRows";
import { CapyEmptyState } from "../CapyListKit";

/** The Issues tab: the thread's linked issues; a click opens one beside it. */
export function ThreadIssuesPanel({ threadRef }: { threadRef: ScopedThreadRef }) {
  const issues = useThreadShell(threadRef)?.issues ?? [];
  if (issues.length === 0) {
    return (
      <CapyEmptyState
        icon={<CircleDashedIcon className="size-4" />}
        title={<T>No linked issues</T>}
        description={
          <T>Issues the agent works on, or that you link to this thread, show up here.</T>
        }
      />
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
      <ThreadDetailsIssueRows
        links={issues}
        threadRef={threadRef}
        compact={false}
        mountScope="linked-items"
      />
    </div>
  );
}
