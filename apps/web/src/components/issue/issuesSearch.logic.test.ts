import { describe, expect, it } from "vite-plus/test";
import {
  EnvironmentId,
  IssueTrackerKind,
  ProjectId,
  type IssueListResult,
} from "@t3tools/contracts";

import {
  createIssueAnswerUnion,
  issueInvolvementsFor,
  issueListTargets,
  issuesSearchFromUrl,
  unionIssueAnswers,
} from "./issuesSearch.logic";

describe("issueListTargets", () => {
  it("leaves hidden projects out and skips an environment with every project hidden", () => {
    const laptop = EnvironmentId.make("laptop");
    const vps = EnvironmentId.make("vps");
    const projects = [
      { environmentId: laptop, id: ProjectId.make("web") },
      { environmentId: laptop, id: ProjectId.make("api") },
      { environmentId: vps, id: ProjectId.make("docs") },
    ];
    const input = { state: "open" } as const;
    const hidden = [
      [laptop, ProjectId.make("api")],
      [laptop, ProjectId.make("removed")],
      [vps, ProjectId.make("docs")],
    ] as const;
    expect(issueListTargets([laptop, vps], projects, hidden, input)).toEqual([
      { environmentId: laptop, input: { state: "open", excludeProjectIds: ["api"] } },
    ]);
    // Before the project list loads, the saved choice still leaves its projects out.
    expect(issueListTargets([laptop, vps], [], hidden, input)).toEqual([
      { environmentId: laptop, input: { state: "open", excludeProjectIds: ["api", "removed"] } },
      { environmentId: vps, input: { state: "open", excludeProjectIds: ["docs"] } },
    ]);
    expect(issueListTargets([laptop, vps], projects, undefined, input)).toEqual([
      { environmentId: laptop, input },
      { environmentId: vps, input },
    ]);
  });
});

const tracker = IssueTrackerKind.make("github");
const summary = {
  tracker,
  host: "github.com",
  projectCount: 1,
  configured: true,
  capabilities: null,
  detail: null,
};
function entry(key: string, updatedAt: string) {
  return {
    tracker,
    host: "github.com",
    scope: "owner/repo",
    key,
    displayKey: `#${key}`,
    title: `Issue ${key}`,
    url: `https://github.com/owner/repo/issues/${key}`,
    projectId: ProjectId.make("project-1"),
    projectTitle: "repo",
    state: { category: "open", name: "Open" },
    createdAt: updatedAt,
    updatedAt,
    closedAt: null,
    author: null,
    assignees: [],
    labels: [],
    commentCount: 0,
  } as unknown as IssueListResult["entries"][number];
}
function answer(
  entries: IssueListResult["entries"],
  patch: Partial<IssueListResult> = {},
): IssueListResult {
  return {
    viewers: { "github.com": "me" },
    trackers: [summary],
    entries,
    errors: [],
    nextCursors: { "github.com owner/repo": "next" },
    ...patch,
  };
}

describe("For you", () => {
  it("reads the three involvements, and a single choice as itself", () => {
    expect(issueInvolvementsFor("for-you")).toEqual(["assigned", "authored", "mentioned"]);
    expect(issueInvolvementsFor("mentioned")).toEqual(["mentioned"]);
  });

  it("is the default when the URL names no one", () => {
    expect(issuesSearchFromUrl({}).who).toBe("for-you");
    expect(issuesSearchFromUrl({ who: "all" }).who).toBe("all");
    expect(issuesSearchFromUrl({ layout: "board" }).layout).toBe("board");
    expect(issuesSearchFromUrl({ layout: "grid" }).layout).toBeUndefined();
  });

  it("lists each issue once, newest first, without cursors", () => {
    const union = unionIssueAnswers(
      [
        answer([entry("1", "2026-10-01T00:00:00.000Z"), entry("2", "2026-10-03T00:00:00.000Z")]),
        answer([entry("2", "2026-10-03T00:00:00.000Z"), entry("3", "2026-10-02T00:00:00.000Z")], {
          trackers: [{ ...summary, configured: false }],
          errors: [{ projectId: ProjectId.make("p"), projectTitle: "p", message: "boom" }],
        }),
        answer([], {
          errors: [{ projectId: ProjectId.make("p"), projectTitle: "p", message: "boom" }],
        }),
      ],
      "updated",
    );
    expect(union.entries.map((row) => row.key)).toEqual(["2", "3", "1"]);
    expect(union.trackers).toEqual([summary]);
    expect(union.errors).toHaveLength(1);
    expect(union.nextCursors).toEqual({});
  });

  it("keeps an unchanged union's identity per environment", () => {
    const laptop = EnvironmentId.make("laptop");
    const a = answer([entry("1", "2026-10-01T00:00:00.000Z")]);
    const b = answer([entry("2", "2026-10-02T00:00:00.000Z")]);
    const fold = createIssueAnswerUnion();
    const first = fold(
      [
        [laptop, a],
        [laptop, b],
      ],
      "updated",
    );
    expect(first).toHaveLength(1);
    const again = fold(
      [
        [laptop, a],
        [laptop, b],
      ],
      "updated",
    );
    expect(again[0]?.[1]).toBe(first[0]?.[1]);
    expect(fold([[laptop, a]], "updated")[0]?.[1]).not.toBe(first[0]?.[1]);
  });
});
