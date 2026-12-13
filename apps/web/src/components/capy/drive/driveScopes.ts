import {
  PERSONAL_DRIVE_SCOPE,
  WORKSPACE_DRIVE_SCOPE,
  captainDriveScope,
  personalProjectDriveScope,
  projectDriveScope,
  type DriveScopeSummary,
  type DriveSummaryResult,
  type EnvironmentId,
} from "@t3tools/contracts";
import { useGT } from "gt-react";

import { useCaptains } from "../../../capy/captains";
import type { CaptainProfile } from "../../../capy/captainsStore";
import { useProjects } from "../../../state/entities";
import { useEnvironmentQuery } from "../../../state/query";
import { driveSummary } from "./driveState";

export type DriveScopeKind =
  | "captain"
  | "personal-project"
  | "project"
  | "personal"
  | "workspace"
  | "other";

export interface DriveScopeRow {
  readonly scope: string;
  readonly kind: DriveScopeKind;
  readonly label: string;
  readonly sharedWith: string;
  readonly fileCount: number;
  readonly totalBytes: number;
  readonly updatedAt: string | null;
  readonly captain: CaptainProfile | null;
  readonly projectId: string | null;
}

/** Joins the scopes that exist on disk with the ones threads here can write to. */
export function useDriveScopes(environmentId: EnvironmentId | null) {
  const gt = useGT();
  const projects = useProjects();
  const captains = useCaptains();
  const query = useEnvironmentQuery(
    environmentId === null ? null : driveSummary({ environmentId, input: {} }),
  );
  const onDisk = new Map<string, DriveScopeSummary>(
    (query.data?.scopes ?? []).map((summary) => [summary.scope, summary]),
  );
  const rows: Array<DriveScopeRow> = [];
  const seen = new Set<string>();
  const push = (row: Omit<DriveScopeRow, "fileCount" | "totalBytes" | "updatedAt">) => {
    const summary = onDisk.get(row.scope);
    seen.add(row.scope);
    rows.push({
      ...row,
      fileCount: summary?.fileCount ?? 0,
      totalBytes: summary?.totalBytes ?? 0,
      updatedAt: summary?.updatedAt ?? null,
    });
  };

  for (const captain of captains) {
    if (captain.environmentId !== environmentId) continue;
    push({
      scope: captainDriveScope(captain.threadId),
      kind: "captain",
      label: captain.name,
      sharedWith: gt`This Captain and its crew`,
      captain,
      projectId: null,
    });
  }
  for (const project of projects) {
    if (project.environmentId !== environmentId || project.isScratch) continue;
    push({
      scope: personalProjectDriveScope(project.id),
      kind: "personal-project",
      label: gt`Your drive in ${{ project: project.title }}`,
      sharedWith: gt`Your threads in ${{ project: project.title }}`,
      captain: null,
      projectId: project.id,
    });
    push({
      scope: projectDriveScope(project.id),
      kind: "project",
      label: project.title,
      sharedWith: gt`Every thread in ${{ project: project.title }}`,
      captain: null,
      projectId: project.id,
    });
  }
  push({
    scope: PERSONAL_DRIVE_SCOPE,
    kind: "personal",
    label: gt`Your drive`,
    sharedWith: gt`All your threads`,
    captain: null,
    projectId: null,
  });
  push({
    scope: WORKSPACE_DRIVE_SCOPE,
    kind: "workspace",
    label: gt`Workspace`,
    sharedWith: gt`Every project on this machine`,
    captain: null,
    projectId: null,
  });
  // Folders an agent made, or whose project is gone, stay visible so nothing hides on disk.
  for (const summary of onDisk.values()) {
    if (seen.has(summary.scope)) continue;
    push({
      scope: summary.scope,
      kind: "other",
      label: summary.scope,
      sharedWith: gt`Threads that know its path`,
      captain: null,
      projectId: null,
    });
  }
  return { rows, query, summary: query.data satisfies DriveSummaryResult | null };
}
