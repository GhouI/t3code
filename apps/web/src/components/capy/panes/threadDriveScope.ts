import { captainDriveScope, projectDriveScope } from "@t3tools/contracts";

/** What a thread's Overview reads its Drive from: the lead Captain's drive, else its project's. */
interface ThreadDriveScopeInput {
  readonly environmentId: string;
  readonly threadId: string;
  /** The Captain that launched or delegated to this thread, if any. */
  readonly parentThreadId: string | null;
  readonly rootThreadId: string | null;
  readonly projectId: string | null;
  /** Captains keyed by `environment:thread`. */
  readonly captainKeys: ReadonlySet<string>;
}

export function threadDriveScope(input: ThreadDriveScopeInput): string | null {
  // The thread itself, then the Captain that delegated to it, then that crew's root.
  for (const threadId of [input.threadId, input.parentThreadId, input.rootThreadId]) {
    if (threadId !== null && input.captainKeys.has(`${input.environmentId}:${threadId}`)) {
      return captainDriveScope(threadId);
    }
  }
  return input.projectId === null ? null : projectDriveScope(input.projectId);
}
