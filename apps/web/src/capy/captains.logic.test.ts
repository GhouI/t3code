import { ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  type CaptainShell,
  captainAttention,
  crewByCaptain,
  crewStatus,
  crewSummary,
  withoutCaptainThreads,
} from "./captains.logic";

const ENV = "env-a" as CaptainShell["environmentId"];

function shell(
  id: string,
  overrides: Partial<Omit<CaptainShell, "source">> & {
    readonly captain?: { name: string; avatar: number };
    readonly launchedBy?: string;
    readonly subagentOf?: string;
  } = {},
): CaptainShell {
  const { captain, launchedBy, subagentOf, ...rest } = overrides;
  return {
    environmentId: ENV,
    id: ThreadId.make(id),
    title: id,
    lineage: {
      parentThreadId: subagentOf === undefined ? null : ThreadId.make(subagentOf),
      relationshipToParent: subagentOf === undefined ? null : "subagent",
      rootThreadId: ThreadId.make(subagentOf ?? id),
    },
    archivedAt: null,
    deletedAt: null,
    runtime: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    latestRun: null,
    updatedAt: "2026-12-13T10:00:00.000Z",
    source: {
      ...(captain === undefined ? {} : { captain }),
      ...(launchedBy === undefined ? {} : { launchedBy: ThreadId.make(launchedBy) }),
    },
    ...rest,
  };
}

const running = { runtime: { status: "running" } } as unknown as Partial<CaptainShell>;
const finished = { latestRun: { status: "completed" } } as unknown as Partial<CaptainShell>;

describe("crewByCaptain", () => {
  it("groups launched threads and subagents under their Captain, newest first", () => {
    const captain = shell("luka", { captain: { name: "Luka", avatar: 3 } });
    const launched = shell("rotate-key", {
      launchedBy: "luka",
      updatedAt: "2026-12-13T09:00:00.000Z",
    });
    const subagent = shell("lint", { subagentOf: "luka", updatedAt: "2026-12-13T11:00:00.000Z" });
    const stranger = shell("other", { launchedBy: "not-a-captain" });
    const archived = shell("gone", { launchedBy: "luka", archivedAt: "2026-12-13T08:00:00.000Z" });

    const crews = crewByCaptain([captain, launched, subagent, stranger, archived]);

    expect(crews.get(`${ENV}:luka`)?.map((thread) => thread.id)).toEqual(["lint", "rotate-key"]);
    expect(crews.size).toBe(1);
  });

  it("keeps environments apart", () => {
    const captain = shell("luka", { captain: { name: "Luka", avatar: 3 } });
    const elsewhere = {
      ...shell("crew", { launchedBy: "luka" }),
      environmentId: "env-b" as CaptainShell["environmentId"],
    };
    expect(crewByCaptain([captain, elsewhere]).size).toBe(0);
  });
});

describe("crew status and attention", () => {
  it("reads a thread as approval, input, working, done or idle", () => {
    expect(crewStatus(shell("a", { hasPendingApprovals: true }))).toBe("approval");
    expect(crewStatus(shell("b", { pendingSubagentRequest: "user_input" }))).toBe("input");
    expect(crewStatus(shell("c", running))).toBe("working");
    expect(crewStatus(shell("d", { ...running, blockedOnThreadWait: true }))).toBe("idle");
    expect(crewStatus(shell("e", finished))).toBe("done");
    expect(crewStatus(shell("f"))).toBe("idle");
  });

  it("puts the Captain's own request first, then the crew's oldest", () => {
    const captain = shell("luka", { captain: { name: "Luka", avatar: 3 } });
    const newer = shell("newer", { hasPendingUserInput: true });
    const older = shell("older", { hasPendingApprovals: true });
    // Crews arrive newest first, so the last waiting thread has waited longest.
    expect(captainAttention(captain, [newer, older])).toMatchObject({
      thread: { id: "older" },
      kind: "approval",
      own: false,
    });
    const asking = { ...captain, hasPendingUserInput: true };
    expect(captainAttention(asking, [newer, older])).toMatchObject({ kind: "input", own: true });
    expect(captainAttention(captain, [shell("quiet", running)])).toBeNull();
  });

  it("counts the crew and those working", () => {
    expect(crewSummary([shell("a", running), shell("b", finished), shell("c")])).toEqual({
      total: 3,
      working: 1,
    });
  });
});

describe("withoutCaptainThreads", () => {
  const captain = shell("luka", { captain: { name: "Luka", avatar: 3 } });
  const crew = shell("rotate-key", { launchedBy: "luka" });
  const plain = shell("plain");

  it("returns the same list when no thread is a Captain", () => {
    const threads = [plain, shell("launched", { launchedBy: "plain" })];
    expect(withoutCaptainThreads(threads, false)).toBe(threads);
  });

  it("hides Captains, and their crew unless asked to show it", () => {
    expect(withoutCaptainThreads([captain, crew, plain], false).map((t) => t.id)).toEqual([
      "plain",
    ]);
    expect(withoutCaptainThreads([captain, crew, plain], true).map((t) => t.id)).toEqual([
      "rotate-key",
      "plain",
    ]);
  });
});
