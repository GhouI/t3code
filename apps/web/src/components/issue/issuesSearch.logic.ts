import { pullRequestFilterProjects } from "@t3tools/client-runtime/pull-request-project-filter";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { issueTrackerKey } from "@t3tools/client-runtime/issue-list";
import {
  ISSUE_LIST_MAX_EXCLUDED_PROJECTS,
  type EnvironmentId,
  type IssueInvolvement,
  type IssueListEntry,
  type IssueListInput,
  type IssueListResult,
  type IssueListSort,
  type ProjectId,
} from "@t3tools/contracts";
import type { IssueListTarget } from "@t3tools/client-runtime/state/issues";

import { boundIssueFilterText, type IssueWho } from "./issueListPreferences";
import type { IssuesSearch } from "./IssuesPage";

// The router reads a bare `key=42` as a number.
const bounded = (value: unknown): string | undefined => {
  const text = typeof value === "number" ? String(value) : value;
  const trimmed = typeof text === "string" ? text.trim() : "";
  return trimmed ? boundIssueFilterText(trimmed) || undefined : undefined;
};

const labels = (raw: unknown): ReadonlyArray<string> | undefined => {
  const names = (Array.isArray(raw) ? raw : [raw]).flatMap((name) => bounded(name) ?? []);
  return names.length === 0 ? undefined : names.slice(0, 20);
};

const projectPairs = (raw: unknown): IssuesSearch["hideProjects"] => {
  const pairs = (Array.isArray(raw) ? raw : []).flatMap((pair) => {
    const environmentId = Array.isArray(pair) ? bounded(pair[0]) : undefined;
    const projectId = Array.isArray(pair) ? bounded(pair[1]) : undefined;
    return environmentId && projectId
      ? [[environmentId as EnvironmentId, projectId as ProjectId] as const]
      : [];
  });
  return pairs.length === 0 ? undefined : pairs.slice(0, ISSUE_LIST_MAX_EXCLUDED_PROJECTS);
};

// Every optional key is an own key, even when undefined: the router lays these over the parent
// route's unvalidated search, where a key left out would keep its raw value.
export const issuesSearchFromUrl = (raw: Record<string, unknown>): IssuesSearch => ({
  who:
    raw.who === "all" || raw.who === "assigned" || raw.who === "authored" || raw.who === "mentioned"
      ? raw.who
      : "for-you",
  status: raw.status === "closed" || raw.status === "all" ? raw.status : "open",
  hideProjects: projectPairs(raw.hideProjects),
  host: bounded(raw.host),
  q: bounded(raw.q),
  label: labels(raw.label),
  assignee: bounded(raw.assignee),
  order: raw.order === "created" ? "created" : undefined,
  layout: raw.layout === "board" ? "board" : undefined,
  selectedEnvironmentId: bounded(raw.selectedEnvironmentId) as EnvironmentId | undefined,
  selectedProjectId: bounded(raw.selectedProjectId) as ProjectId | undefined,
  selectedHost: bounded(raw.selectedHost),
  tracker: bounded(raw.tracker),
  scope: bounded(raw.scope),
  key: bounded(raw.key),
});

/**
 * One choice per project: projects on one repository can read different Linear teams. Scratch
 * projects stay, since Settings can bind one to a Linear team.
 */
export const issueFilterProjects = (
  projects: ReadonlyArray<EnvironmentProject>,
  environmentLabels: ReadonlyMap<EnvironmentId, string>,
) =>
  pullRequestFilterProjects(
    projects.map((project) => ({ ...project, repositoryIdentity: null })),
    environmentLabels,
  );

/** The same key as `pullRequestProjectKey`. */
const projectKey = (project: { readonly id: ProjectId; readonly environmentId: EnvironmentId }) =>
  JSON.stringify([project.environmentId, project.id]);

export const issueProjectKeys = (pairs: IssuesSearch["hideProjects"]): ReadonlySet<string> =>
  new Set((pairs ?? []).map((pair) => JSON.stringify(pair)));

/**
 * Each environment leaves out its hidden projects, named from the saved pairs so a listing sent
 * before the project list loads still leaves them out. One with every project hidden is not read.
 * Rows past the request limit are hidden on the client.
 */
export function issueListTargets(
  environmentIds: ReadonlyArray<EnvironmentId>,
  projects: ReadonlyArray<{ readonly id: ProjectId; readonly environmentId: EnvironmentId }>,
  hidden: IssuesSearch["hideProjects"],
  input: IssueListInput,
): ReadonlyArray<IssueListTarget> {
  const keys = issueProjectKeys(hidden);
  return environmentIds.flatMap((environmentId) => {
    const own = projects.filter((project) => project.environmentId === environmentId);
    if (own.length > 0 && own.every((project) => keys.has(projectKey(project)))) return [];
    const excludeProjectIds = (
      own.length > 0
        ? own.filter((project) => keys.has(projectKey(project))).map((project) => project.id)
        : (hidden ?? [])
            .filter(([environment]) => environment === environmentId)
            .map(([, projectId]) => projectId)
    ).slice(0, ISSUE_LIST_MAX_EXCLUDED_PROJECTS);
    return [
      {
        environmentId,
        input: excludeProjectIds.length ? { ...input, excludeProjectIds } : input,
      },
    ];
  });
}

/** The tracker listings a choice reads: "For you" is three, merged on the client. */
export const issueInvolvementsFor = (who: IssueWho): ReadonlyArray<IssueInvolvement> =>
  who === "for-you" ? ["assigned", "authored", "mentioned"] : [who];

const byDate = (sort: IssueListSort) => (a: IssueListEntry, b: IssueListEntry) =>
  (sort === "created" ? b.createdAt : b.updatedAt).localeCompare(
    sort === "created" ? a.createdAt : a.updatedAt,
  );

/**
 * Several listings of one environment as one answer: each issue once, each tracker once (a
 * readable copy wins), newest first. The union has no cursors, so it reads first pages only.
 */
export function unionIssueAnswers(
  answers: ReadonlyArray<IssueListResult>,
  sort: IssueListSort,
): IssueListResult {
  const entries = new Map<string, IssueListEntry>();
  const trackers = new Map<string, IssueListResult["trackers"][number]>();
  const errors = new Map<string, IssueListResult["errors"][number]>();
  const scopes = new Map<string, NonNullable<IssueListResult["scopes"]>[number]>();
  const viewers: Record<string, string> = {};
  for (const answer of answers) {
    Object.assign(viewers, answer.viewers);
    for (const entry of answer.entries) if (!entries.has(entry.url)) entries.set(entry.url, entry);
    for (const tracker of answer.trackers) {
      const existing = trackers.get(issueTrackerKey(tracker));
      if (existing === undefined || (!existing.configured && tracker.configured))
        trackers.set(issueTrackerKey(tracker), tracker);
    }
    for (const error of answer.errors) errors.set(`${error.projectId}\n${error.message}`, error);
    for (const scope of answer.scopes ?? [])
      scopes.set(`${scope.projectId}\n${scope.host ?? ""}\n${scope.scope}`, scope);
  }
  return {
    viewers,
    trackers: [...trackers.values()],
    entries: [...entries.values()].toSorted(byDate(sort)),
    errors: [...errors.values()],
    nextCursors: {},
    ...(answers.some((answer) => answer.scopes !== undefined)
      ? { scopes: [...scopes.values()] }
      : {}),
  };
}

/**
 * Folds every environment's listings into one answer each. Remembers its last inputs, so an
 * unchanged union keeps its identity and the page does not start its listing over.
 */
export function createIssueAnswerUnion() {
  let previous = new Map<
    EnvironmentId,
    { parts: ReadonlyArray<IssueListResult>; sort: IssueListSort; answer: IssueListResult }
  >();
  return (
    answers: ReadonlyArray<readonly [EnvironmentId, IssueListResult]>,
    sort: IssueListSort,
  ): ReadonlyArray<readonly [EnvironmentId, IssueListResult]> => {
    const parts = new Map<EnvironmentId, IssueListResult[]>();
    for (const [environmentId, answer] of answers) {
      const list = parts.get(environmentId) ?? [];
      list.push(answer);
      parts.set(environmentId, list);
    }
    const next = new Map<
      EnvironmentId,
      { parts: ReadonlyArray<IssueListResult>; sort: IssueListSort; answer: IssueListResult }
    >();
    for (const [environmentId, list] of parts) {
      const held = previous.get(environmentId);
      const same =
        held !== undefined &&
        held.sort === sort &&
        held.parts.length === list.length &&
        held.parts.every((part, index) => part === list[index]);
      next.set(
        environmentId,
        same ? held : { parts: list, sort, answer: unionIssueAnswers(list, sort) },
      );
    }
    previous = next;
    return [...next].map(([environmentId, { answer }]) => [environmentId, answer] as const);
  };
}
