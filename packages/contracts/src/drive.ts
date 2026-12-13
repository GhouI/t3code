import * as Schema from "effect/Schema";

import { IsoDateTime, NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

/**
 * The Drive: folders under the server's state directory that threads share. A scope is one
 * folder (`personal`, `project-<id>`, `captain-<threadId>`); agents read and write it by path.
 */
export const DRIVE_TEXT_READ_MAX_BYTES = 1024 * 1024;
export const DRIVE_WRITE_MAX_BYTES = 16 * 1024 * 1024;
export const DRIVE_LIST_MAX_FILES = 2_000;
/** Memory notes live in this folder of a scope, one markdown file each. */
export const DRIVE_MEMORY_FOLDER = "memory";

/** Every thread on this machine. */
export const PERSONAL_DRIVE_SCOPE = "personal";
/** Shared by every project on this machine, the local stand-in for an organization drive. */
export const WORKSPACE_DRIVE_SCOPE = "workspace";

const driveScopePart = (id: string) => id.replaceAll(/[^A-Za-z0-9_.-]/g, "_");
/** Every thread in a project. */
export const projectDriveScope = (projectId: string) => `project-${driveScopePart(projectId)}`;
/** The user's own notes for one project, apart from what the project's threads share. */
export const personalProjectDriveScope = (projectId: string) =>
  `personal-project-${driveScopePart(projectId)}`;
/** A Captain and the crew it delegates to. */
export const captainDriveScope = (threadId: string) => `captain-${driveScopePart(threadId)}`;

/** Memory text a turn carries at most; older notes past it are listed by path only. */
export const AGENT_MEMORY_MAX_BYTES = 8 * 1024;

/**
 * The scopes whose memories a thread's agent receives: its Captains' (the thread itself, then
 * its parent and root, when they lead a crew), its project's, then the Everywhere notes.
 */
export function agentMemoryScopes(input: {
  readonly projectId: string | null;
  readonly threadIds: ReadonlyArray<string>;
}): ReadonlyArray<string> {
  const scopes = [
    ...input.threadIds.map(captainDriveScope),
    ...(input.projectId === null ? [] : [projectDriveScope(input.projectId)]),
    PERSONAL_DRIVE_SCOPE,
  ];
  return [...new Set(scopes)];
}

export interface AgentMemoryCandidate {
  readonly scope: string;
  readonly path: string;
  readonly updatedAt: string;
  readonly text: string;
}

/**
 * Newest first, whole notes only, until `maxBytes` of text is used; the rest are left for the
 * agent to open by path. A note that alone is too large never blocks the older ones after it.
 */
export function selectAgentMemories<Memory extends AgentMemoryCandidate>(
  memories: ReadonlyArray<Memory>,
  maxBytes: number = AGENT_MEMORY_MAX_BYTES,
): { readonly included: ReadonlyArray<Memory>; readonly omitted: ReadonlyArray<Memory> } {
  const encoder = new TextEncoder();
  const included: Array<Memory> = [];
  const omitted: Array<Memory> = [];
  let used = 0;
  const ordered = [...memories].sort(
    (a, b) =>
      b.updatedAt.localeCompare(a.updatedAt) ||
      a.scope.localeCompare(b.scope) ||
      a.path.localeCompare(b.path),
  );
  for (const memory of ordered) {
    const size = encoder.encode(memory.text.trim()).byteLength;
    if (size === 0) continue;
    if (used + size <= maxBytes) {
      included.push(memory);
      used += size;
    } else {
      omitted.push(memory);
    }
  }
  return { included, omitted };
}

export const DriveScopeId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(200),
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/),
);
export type DriveScopeId = typeof DriveScopeId.Type;

// Scope-relative, "/"-separated; the server rejects `..` and absolute paths.
export const DriveFilePath = TrimmedNonEmptyString.check(Schema.isMaxLength(1024));
export type DriveFilePath = typeof DriveFilePath.Type;

export const DriveScopeSummary = Schema.Struct({
  scope: DriveScopeId,
  path: TrimmedNonEmptyString,
  fileCount: NonNegativeInt,
  totalBytes: NonNegativeInt,
  updatedAt: Schema.NullOr(IsoDateTime),
});
export type DriveScopeSummary = typeof DriveScopeSummary.Type;

export const DriveSummaryInput = Schema.Struct({});
export type DriveSummaryInput = typeof DriveSummaryInput.Type;

export const DriveSummaryResult = Schema.Struct({
  rootPath: TrimmedNonEmptyString,
  /** Size of the volume the drive is on, when the host can tell. */
  capacityBytes: Schema.NullOr(NonNegativeInt),
  scopes: Schema.Array(DriveScopeSummary),
});
export type DriveSummaryResult = typeof DriveSummaryResult.Type;

export const DriveListFilesInput = Schema.Struct({
  scope: DriveScopeId,
  /** Only files under this folder. */
  prefix: Schema.optionalKey(DriveFilePath),
  /** Include the text of small text files, so a list of notes needs one request. */
  includeText: Schema.optionalKey(Schema.Boolean),
});
export type DriveListFilesInput = typeof DriveListFilesInput.Type;

export const DriveFile = Schema.Struct({
  path: TrimmedNonEmptyString,
  byteLength: NonNegativeInt,
  updatedAt: IsoDateTime,
  text: Schema.optionalKey(Schema.String),
});
export type DriveFile = typeof DriveFile.Type;

export const DriveListFilesResult = Schema.Struct({
  /** Absolute path of the scope folder on the host. */
  path: TrimmedNonEmptyString,
  files: Schema.Array(DriveFile),
  truncated: Schema.Boolean,
});
export type DriveListFilesResult = typeof DriveListFilesResult.Type;

export const DriveReadFileInput = Schema.Struct({
  scope: DriveScopeId,
  path: DriveFilePath,
});
export type DriveReadFileInput = typeof DriveReadFileInput.Type;

export const DriveReadFileResult = Schema.Struct({
  path: TrimmedNonEmptyString,
  byteLength: NonNegativeInt,
  updatedAt: IsoDateTime,
  /** Binary files come back without contents; previews load them as assets. */
  binary: Schema.Boolean,
  contents: Schema.String,
  truncated: Schema.Boolean,
});
export type DriveReadFileResult = typeof DriveReadFileResult.Type;

export const DriveWriteFileInput = Schema.Struct({
  scope: DriveScopeId,
  path: DriveFilePath,
  contents: Schema.String,
  encoding: Schema.optionalKey(Schema.Literals(["utf8", "base64"])),
  /** Refuse to replace an existing file. */
  createOnly: Schema.optionalKey(Schema.Boolean),
});
export type DriveWriteFileInput = typeof DriveWriteFileInput.Type;

export const DriveWriteFileResult = Schema.Struct({
  path: TrimmedNonEmptyString,
  byteLength: NonNegativeInt,
  updatedAt: IsoDateTime,
});
export type DriveWriteFileResult = typeof DriveWriteFileResult.Type;

export const DriveDeleteFileInput = Schema.Struct({
  scope: DriveScopeId,
  path: DriveFilePath,
});
export type DriveDeleteFileInput = typeof DriveDeleteFileInput.Type;

export const DriveDeleteFileResult = Schema.Struct({});
export type DriveDeleteFileResult = typeof DriveDeleteFileResult.Type;

export const DriveFailure = Schema.Literals([
  "invalid_path",
  "not_found",
  "already_exists",
  "too_large",
  "operation_failed",
]);
export type DriveFailure = typeof DriveFailure.Type;

export class DriveError extends Schema.TaggedError<DriveError>()("DriveError", {
  failure: DriveFailure,
  message: TrimmedNonEmptyString,
  cause: Schema.optional(Schema.Defect()),
}) {}
