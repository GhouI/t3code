import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import { issueEntryKey } from "@t3tools/client-runtime/state/issues";
import type { IssueListSort, IssueState } from "@t3tools/contracts";

import { issueStatusRank } from "./issuePresentation";

export interface IssueStatusGroup {
  readonly key: string;
  readonly title: string;
  readonly rank: number;
  readonly closed: boolean;
  /** The state the group stands for, for its glyph and as the target of a move into it. */
  readonly state: IssueState;
  readonly rows: ReadonlyArray<EnvironmentIssueEntry>;
}

const issueStateGroupKey = (state: IssueState) => `${state.category}:${state.name.toLowerCase()}`;

/** One row across environments: the same issue read twice is one card. */
export const issueBoardEntryKey = (entry: EnvironmentIssueEntry) =>
  `${entry.environmentId}\u0000${issueEntryKey(entry)}`;

const statusOrder = (a: IssueStatusGroup, b: IssueStatusGroup) =>
  a.rank - b.rank || a.title.localeCompare(b.title);

/**
 * Capy groups issues by status rather than by tracker: one section per workflow state, in
 * workflow order, each newest first by the chosen date.
 */
export function issueStatusGroups(
  rows: ReadonlyArray<EnvironmentIssueEntry>,
  order: IssueListSort,
): ReadonlyArray<IssueStatusGroup> {
  const byKey = new Map<string, { group: IssueStatusGroup; rows: EnvironmentIssueEntry[] }>();
  for (const row of rows) {
    const key = issueStateGroupKey(row.state);
    let slot = byKey.get(key);
    if (slot === undefined) {
      slot = {
        group: {
          key,
          title: row.state.name,
          rank: issueStatusRank(row.state),
          closed: row.state.category === "closed",
          state: row.state,
          rows: [],
        },
        rows: [],
      };
      byKey.set(key, slot);
    }
    slot.rows.push(row);
  }
  const date = (row: EnvironmentIssueEntry) =>
    order === "created" ? row.createdAt : row.updatedAt;
  return [...byKey.values()]
    .map(({ group, rows: grouped }) => ({
      ...group,
      rows: grouped.toSorted((a, b) => date(b).localeCompare(date(a))),
    }))
    .toSorted(statusOrder);
}

/**
 * The board's columns: every listed status, plus an empty column for each state the dragged
 * issue can move to that no listed issue is in, so a drop has somewhere to land.
 */
export function issueBoardColumns(
  groups: ReadonlyArray<IssueStatusGroup>,
  moveTargets: ReadonlyArray<IssueState>,
): ReadonlyArray<IssueStatusGroup> {
  const listed = new Set(groups.map((group) => group.key));
  const extra = moveTargets
    .filter((state) => !listed.has(issueStateGroupKey(state)))
    .map((state): IssueStatusGroup => ({
      key: issueStateGroupKey(state),
      title: state.name,
      rank: issueStatusRank(state),
      closed: state.category === "closed",
      state,
      rows: [],
    }));
  return extra.length === 0 ? groups : [...groups, ...extra].toSorted(statusOrder);
}

/** A move sent to the tracker, shown until the list reads the issue again. */
export interface IssueStateOverride {
  readonly state: IssueState;
  /** The row's `updatedAt` when it moved; a newer read of the row supersedes the override. */
  readonly updatedAt: string;
}

export function withIssueStateOverrides(
  rows: ReadonlyArray<EnvironmentIssueEntry>,
  overrides: ReadonlyMap<string, IssueStateOverride>,
): ReadonlyArray<EnvironmentIssueEntry> {
  if (overrides.size === 0) return rows;
  return rows.map((row) => {
    const override = overrides.get(issueBoardEntryKey(row));
    return override !== undefined && override.updatedAt === row.updatedAt
      ? { ...row, state: override.state }
      : row;
  });
}
