import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ThreadCaptain } from "@t3tools/contracts";

/** The fields of a thread shell the Captain logic reads. */
export type CaptainShell = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "lineage"
  | "archivedAt"
  | "deletedAt"
  | "runtime"
  | "blockedOnThreadWait"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "latestRun"
  | "updatedAt"
  | "title"
> & {
  readonly source: Pick<EnvironmentThreadShell["source"], "captain" | "launchedBy">;
};

type CrewStatus = "approval" | "input" | "working" | "done" | "idle";

export const captainKey = (thread: Pick<CaptainShell, "environmentId" | "id">) =>
  `${thread.environmentId}:${thread.id}`;

/** The Captain profile the server keeps on the thread, if it is a Captain. */
export function captainOf(thread: Pick<CaptainShell, "source">): ThreadCaptain | null {
  return thread.source.captain ?? null;
}

const isLive = (thread: Pick<CaptainShell, "archivedAt" | "deletedAt">) =>
  thread.archivedAt === null && thread.deletedAt === null;

/** The Captain a thread works for: the one that launched it or delegated it as a subagent. */
export function crewCaptainId(thread: Pick<CaptainShell, "lineage" | "source">): string | null {
  if (thread.source.launchedBy) return thread.source.launchedBy;
  if (thread.lineage.relationshipToParent === "subagent" && thread.lineage.sideChat !== true) {
    return thread.lineage.parentThreadId;
  }
  return null;
}

/** Each Captain's crew, by Captain key, newest activity first. Archived threads have left. */
export function crewByCaptain<T extends CaptainShell>(
  threads: ReadonlyArray<T>,
): ReadonlyMap<string, ReadonlyArray<T>> {
  const captains = new Set(
    threads.filter((thread) => isLive(thread) && captainOf(thread)).map(captainKey),
  );
  const crews = new Map<string, Array<T>>();
  for (const thread of threads) {
    if (!isLive(thread) || captainOf(thread)) continue;
    const captainId = crewCaptainId(thread);
    if (captainId === null) continue;
    const key = `${thread.environmentId}:${captainId}`;
    if (!captains.has(key)) continue;
    const crew = crews.get(key);
    if (crew) crew.push(thread);
    else crews.set(key, [thread]);
  }
  for (const crew of crews.values()) crew.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return crews;
}

export function crewStatus(thread: CaptainShell): CrewStatus {
  if (thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval") return "approval";
  if (thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input") return "input";
  if (thread.runtime !== null && thread.blockedOnThreadWait !== true) return "working";
  return thread.latestRun === null ? "idle" : "done";
}

export interface CaptainAttention<T> {
  readonly thread: T;
  readonly kind: "approval" | "input";
  /** The Captain itself asks, rather than one of its crew. */
  readonly own: boolean;
}

/** What needs the user first: the Captain's own request, else the crew's oldest waiting one. */
export function captainAttention<T extends CaptainShell>(
  captain: T,
  crew: ReadonlyArray<T>,
): CaptainAttention<T> | null {
  const own = crewStatus(captain);
  if (own === "approval" || own === "input") return { thread: captain, kind: own, own: true };
  for (const member of crew.toReversed()) {
    const status = crewStatus(member);
    if (status === "approval" || status === "input") {
      return { thread: member, kind: status, own: false };
    }
  }
  return null;
}

export function crewSummary(crew: ReadonlyArray<CaptainShell>) {
  return {
    total: crew.length,
    working: crew.filter((thread) => crewStatus(thread) === "working").length,
  };
}

/**
 * The sidebar's Threads list leaves out Captains, which have their own section, and unless
 * `showCrew` is on the threads Captains launched. Returns the same array when nothing is hidden.
 */
export function withoutCaptainThreads<T extends CaptainShell>(
  threads: ReadonlyArray<T>,
  showCrew: boolean,
): ReadonlyArray<T> {
  const captains = new Set(threads.filter((thread) => captainOf(thread)).map(captainKey));
  if (captains.size === 0) return threads;
  const hidden = (thread: T) => {
    if (captains.has(captainKey(thread))) return true;
    if (showCrew) return false;
    const captainId = crewCaptainId(thread);
    return captainId !== null && captains.has(`${thread.environmentId}:${captainId}`);
  };
  return threads.some(hidden) ? threads.filter((thread) => !hidden(thread)) : threads;
}
