import {
  PERSONAL_DRIVE_SCOPE,
  WORKSPACE_DRIVE_SCOPE,
  captainDriveScope,
  personalProjectDriveScope,
  projectDriveScope,
  type DriveListFilesResult,
} from "@t3tools/contracts";

const DRIVE_MENTION_LIMIT = 8;
const DRIVE_MENTION_RECENT_LIMIT = 4;

export interface DriveMentionFile {
  readonly scope: string;
  readonly scopeLabel: string;
  /** Absolute path on the host, as project file mentions insert. */
  readonly absolutePath: string;
  readonly name: string;
  readonly updatedAt: string;
}

/** The drives a thread can see: its Captain's, its project's, then the user's and the machine's. */
export function threadDriveScopes(input: {
  readonly projectId: string | null;
  readonly captainThreadIds: ReadonlyArray<string>;
}): ReadonlyArray<string> {
  return [
    ...new Set([
      ...input.captainThreadIds.map(captainDriveScope),
      ...(input.projectId === null
        ? []
        : [personalProjectDriveScope(input.projectId), projectDriveScope(input.projectId)]),
      PERSONAL_DRIVE_SCOPE,
      WORKSPACE_DRIVE_SCOPE,
    ]),
  ];
}

const rank = (file: DriveMentionFile, relative: string, query: string) => {
  const name = file.name.toLowerCase();
  if (name.startsWith(query)) return 0;
  if (name.includes(query)) return 1;
  return relative.toLowerCase().includes(query) ? 2 : -1;
};

/** Files whose name or path matches, best match then newest; the newest few for an empty query. */
export function matchDriveMentionFiles(
  listings: ReadonlyArray<
    { readonly scope: string; readonly scopeLabel: string } & Pick<
      DriveListFilesResult,
      "path" | "files"
    >
  >,
  rawQuery: string,
): ReadonlyArray<DriveMentionFile> {
  const query = rawQuery.trim().toLowerCase();
  const ranked: Array<{ readonly file: DriveMentionFile; readonly rank: number }> = [];
  for (const listing of listings) {
    for (const entry of listing.files) {
      const file = {
        scope: listing.scope,
        scopeLabel: listing.scopeLabel,
        absolutePath: `${listing.path}/${entry.path}`,
        name: entry.path.slice(entry.path.lastIndexOf("/") + 1),
        updatedAt: entry.updatedAt,
      };
      const score = query === "" ? 0 : rank(file, entry.path, query);
      if (score >= 0) ranked.push({ file, rank: score });
    }
  }
  return ranked
    .toSorted((a, b) => a.rank - b.rank || b.file.updatedAt.localeCompare(a.file.updatedAt))
    .slice(0, query === "" ? DRIVE_MENTION_RECENT_LIMIT : DRIVE_MENTION_LIMIT)
    .map((entry) => entry.file);
}
