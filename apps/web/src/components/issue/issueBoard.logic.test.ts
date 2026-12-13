import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import { EnvironmentId, ProjectId, type IssueState } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  issueBoardColumns,
  issueBoardEntryKey,
  issueStatusGroups,
  withIssueStateOverrides,
} from "./issueBoard.logic";

function row(key: string, state: IssueState, updatedAt = "2026-10-01T00:00:00.000Z") {
  return {
    environmentId: EnvironmentId.make("env"),
    tracker: "linear",
    host: "linear.app",
    scope: "ENG",
    key,
    displayKey: `ENG-${key}`,
    title: key,
    url: `https://linear.app/t/issue/ENG-${key}`,
    projectId: ProjectId.make("project"),
    state,
    createdAt: updatedAt,
    updatedAt,
    closedAt: null,
    author: null,
    assignees: [],
    labels: [],
    commentCount: 0,
  } as unknown as EnvironmentIssueEntry;
}

const todo: IssueState = { category: "open", name: "Todo" };
const progress: IssueState = { category: "open", name: "In Progress" };
const backlog: IssueState = { category: "open", name: "Backlog" };
const done: IssueState = { category: "closed", name: "Done", closeReason: "completed" };
const canceled: IssueState = { category: "closed", name: "Canceled", closeReason: "canceled" };

describe("issue board", () => {
  it("groups by status in workflow order, newest first", () => {
    const groups = issueStatusGroups(
      [
        row("1", done),
        row("2", progress, "2026-10-01T00:00:00.000Z"),
        row("3", progress, "2026-10-05T00:00:00.000Z"),
        row("4", { category: "open", name: "todo" }),
        row("5", todo),
      ],
      "updated",
    );
    expect(groups.map((group) => [group.title, group.rows.map((r) => r.key)])).toEqual([
      ["todo", ["4", "5"]],
      ["In Progress", ["3", "2"]],
      ["Done", ["1"]],
    ]);
  });

  it("adds an empty column for each state a dragged issue can move to", () => {
    const groups = issueStatusGroups([row("1", progress)], "updated");
    expect(issueBoardColumns(groups, [])).toBe(groups);
    const columns = issueBoardColumns(groups, [backlog, progress, canceled, done]);
    expect(columns.map((column) => [column.title, column.rows.length])).toEqual([
      ["Backlog", 0],
      ["In Progress", 1],
      ["Done", 0],
      ["Canceled", 0],
    ]);
  });

  it("shows a move until the list reads the issue again", () => {
    const moved = row("1", todo);
    const overrides = new Map([
      [issueBoardEntryKey(moved), { state: done, updatedAt: moved.updatedAt }],
    ]);
    expect(withIssueStateOverrides([moved], overrides)[0]?.state).toEqual(done);
    const reread = row("1", done, "2026-10-09T00:00:00.000Z");
    expect(withIssueStateOverrides([reread], overrides)[0]).toBe(reread);
  });
});
