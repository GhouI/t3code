import {
  AGENT_MEMORY_MAX_BYTES,
  DRIVE_MEMORY_FOLDER,
  PERSONAL_DRIVE_SCOPE,
  agentMemoryScopes,
  selectAgentMemories,
  type AgentMemoryCandidate,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { isWithinRoot } from "../workspace/KnownWorkspaces.ts";

// A note this large is a document, not a memory; it is listed by path instead of read.
const MEMORY_FILE_MAX_BYTES = 64 * 1024;

interface AgentMemory extends AgentMemoryCandidate {
  readonly absolutePath: string;
}

/** The Memory note a thread's first turn carries: folders to write to, then the notes. */
export function renderAgentMemoryNote(input: {
  readonly folders: ReadonlyArray<{ readonly scope: string; readonly path: string }>;
  readonly memories: ReadonlyArray<AgentMemory>;
  readonly maxBytes?: number;
}): string {
  const { included, omitted } = selectAgentMemories(input.memories, input.maxBytes);
  const personal = input.folders.find((folder) => folder.scope === PERSONAL_DRIVE_SCOPE);
  const lines = [
    "## Memory",
    "",
    "The user keeps these notes in T3 Code's Memory for agents. Follow the ones that apply to this task.",
    "To remember something for later threads (a standing rule, a preference, a fact about this project), write one short markdown file per memory into one of these folders. Start it with front matter holding `title:` and `description:` (when it applies).",
    ...input.folders.map(
      (folder) =>
        `- ${folder.path}${folder === personal ? " (everywhere)" : ""}${
          folder.scope.startsWith("project-")
            ? " (this project)"
            : folder.scope.startsWith("captain-")
              ? " (this Captain and its crew)"
              : ""
        }`,
    ),
    "Update an existing note instead of adding a duplicate. Save a memory only when the user asks or it will clearly help later threads.",
  ];
  for (const memory of included) {
    lines.push("", `### ${memory.absolutePath}`, "", memory.text.trim());
  }
  if (omitted.length > 0) {
    lines.push("", "Older memories, not shown here; open the ones that look relevant:");
    for (const memory of omitted) lines.push(`- ${memory.absolutePath}`);
  }
  return lines.join("\n");
}

/** Reads the markdown notes in each scope's memory folder; a missing folder has none. */
const readAgentMemories = Effect.fn("agentMemory.read")(function* (input: {
  readonly driveRoot: string;
  readonly scopes: ReadonlyArray<string>;
}) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const memories: Array<AgentMemory> = [];
  for (const scope of input.scopes) {
    const scopeDir = path.join(input.driveRoot, scope);
    const folder = path.join(scopeDir, DRIVE_MEMORY_FOLDER);
    const names = yield* fileSystem.readDirectory(folder).pipe(Effect.orElseSucceed(() => []));
    const realScope = yield* fileSystem.realPath(scopeDir).pipe(Effect.option);
    if (Option.isNone(realScope)) continue;
    for (const name of names.toSorted()) {
      if (!name.endsWith(".md")) continue;
      const absolutePath = path.join(folder, name);
      const info = yield* fileSystem.stat(absolutePath).pipe(Effect.option);
      if (Option.isNone(info) || info.value.type !== "File") continue;
      // Agents write these folders; never follow a link out of the drive.
      const real = yield* fileSystem.realPath(absolutePath).pipe(Effect.option);
      if (Option.isNone(real) || !isWithinRoot(path, real.value, realScope.value)) continue;
      const updatedAt = Option.match(info.value.mtime, {
        onNone: () => "1970-01-01T00:00:00.000Z",
        onSome: (date) => date.toISOString(),
      });
      const text =
        Number(info.value.size) > MEMORY_FILE_MAX_BYTES
          ? `(${name} is too large to show; open it if it is relevant.)`
          : yield* fileSystem.readFileString(absolutePath).pipe(Effect.orElseSucceed(() => ""));
      memories.push({
        scope,
        path: `${DRIVE_MEMORY_FOLDER}/${name}`,
        absolutePath,
        updatedAt,
        text,
      });
    }
  }
  return memories;
});

/**
 * The Memory note for a thread: the memories that apply to it and where it may save more. Empty
 * when it has none, so threads of a user who keeps no memories carry nothing extra.
 */
export const agentMemoryNoteForThread = Effect.fn("agentMemory.noteForThread")(function* (input: {
  readonly stateDir: string;
  readonly projectId: string | null;
  readonly threadIds: ReadonlyArray<string>;
}) {
  const path = yield* Path.Path;
  const driveRoot = path.join(input.stateDir, "drive");
  const scopes = agentMemoryScopes({ projectId: input.projectId, threadIds: input.threadIds });
  const memories = yield* readAgentMemories({ driveRoot, scopes });
  if (memories.length === 0) return "";
  // Captain folders only exist for threads that lead a crew; offer the others to write to.
  const fileSystem = yield* FileSystem.FileSystem;
  const folders = yield* Effect.filter(
    scopes.map((scope) => ({ scope, path: path.join(driveRoot, scope, DRIVE_MEMORY_FOLDER) })),
    (folder) =>
      folder.scope.startsWith("captain-")
        ? fileSystem.exists(path.dirname(folder.path)).pipe(Effect.orElseSucceed(() => false))
        : Effect.succeed(true),
  );
  return renderAgentMemoryNote({ folders, memories, maxBytes: AGENT_MEMORY_MAX_BYTES });
});
