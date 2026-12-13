import type { DriveListFilesResult, EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { AsyncResult, Atom } from "effect/reactivity";

import { matchDriveMentionFiles, type DriveMentionFile } from "./driveMentions.logic";
import { driveListFiles } from "./driveState";

// Keyed by environment and scopes, so an unchanged thread reuses the atom between keystrokes.
const driveScopeListings = Atom.family((key: string) =>
  Atom.make((get) => {
    const [environmentId, ...scopes] = key.split("\n");
    return scopes.map((scope) => ({
      scope,
      result: get(
        driveListFiles({ environmentId: environmentId as EnvironmentId, input: { scope } }),
      ),
    }));
  }).pipe(Atom.withLabel(`capy-drive-mentions:${key}`)),
);
const NO_LISTINGS = Atom.make<
  ReadonlyArray<{
    readonly scope: string;
    readonly result: AsyncResult.AsyncResult<DriveListFilesResult, unknown>;
  }>
>([]);

/** Lists the thread's drive files while the `@` menu is open. */
export function useDriveMentionFiles(input: {
  readonly enabled: boolean;
  readonly environmentId: EnvironmentId;
  readonly scopes: ReadonlyArray<string>;
  readonly scopeLabel: (scope: string) => string;
  readonly query: string;
}): ReadonlyArray<DriveMentionFile> {
  const listings = useAtomValue(
    input.enabled
      ? driveScopeListings([input.environmentId, ...input.scopes].join("\n"))
      : NO_LISTINGS,
  );
  return matchDriveMentionFiles(
    listings.flatMap(({ scope, result }) => {
      const data = AsyncResult.getOrElse(result, () => null);
      return data === null ? [] : [{ scope, scopeLabel: input.scopeLabel(scope), ...data }];
    }),
    input.query,
  );
}
