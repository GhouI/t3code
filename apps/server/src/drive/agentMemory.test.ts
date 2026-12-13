import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { agentMemoryScopes, selectAgentMemories } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { agentMemoryNoteForThread, renderAgentMemoryNote } from "./agentMemory.ts";

const memory = (path: string, updatedAt: string, text: string, scope = "personal") => ({
  scope,
  path,
  absolutePath: `/drive/${scope}/${path}`,
  updatedAt,
  text,
});

describe("agent memory selection", () => {
  it("orders the thread's scopes: its Captains, its project, then everywhere", () => {
    expect(
      agentMemoryScopes({ projectId: "p/1", threadIds: ["child", "captain", "captain"] }),
    ).toEqual(["captain-child", "captain-captain", "project-p_1", "personal"]);
    expect(agentMemoryScopes({ projectId: null, threadIds: [] })).toEqual(["personal"]);
  });

  it("keeps the newest whole notes within the cap and lists the rest", () => {
    const old = memory("memory/old.md", "2026-01-01T00:00:00.000Z", "a".repeat(40));
    const newest = memory("memory/new.md", "2026-03-01T00:00:00.000Z", "b".repeat(60));
    const middle = memory("memory/mid.md", "2026-02-01T00:00:00.000Z", "c".repeat(50));
    const blank = memory("memory/blank.md", "2026-04-01T00:00:00.000Z", "  \n");
    const { included, omitted } = selectAgentMemories([old, newest, middle, blank], 100);
    // The middle note would overflow; the older, smaller one still fits after it.
    expect(included.map((entry) => entry.path)).toEqual(["memory/new.md", "memory/old.md"]);
    expect(omitted.map((entry) => entry.path)).toEqual(["memory/mid.md"]);
  });

  it("counts bytes, not characters", () => {
    const wide = memory("memory/wide.md", "2026-01-01T00:00:00.000Z", "é".repeat(30));
    expect(selectAgentMemories([wide], 59).included).toEqual([]);
    expect(selectAgentMemories([wide], 60).included).toHaveLength(1);
  });

  it("renders the folders, the included notes and the omitted paths", () => {
    const note = renderAgentMemoryNote({
      folders: [
        { scope: "project-p", path: "/drive/project-p/memory" },
        { scope: "personal", path: "/drive/personal/memory" },
      ],
      memories: [
        memory("memory/a.md", "2026-02-01T00:00:00.000Z", "Use pnpm."),
        memory("memory/b.md", "2026-01-01T00:00:00.000Z", "x".repeat(200), "project-p"),
      ],
      maxBytes: 50,
    });
    expect(note).toContain("- /drive/project-p/memory (this project)");
    expect(note).toContain("- /drive/personal/memory (everywhere)");
    expect(note).toContain("### /drive/personal/memory/a.md\n\nUse pnpm.");
    expect(note).toContain("Older memories, not shown here");
    expect(note).toContain("- /drive/project-p/memory/b.md");
    expect(note).not.toContain("xxxx");
  });
});

it.layer(NodeServices.layer)("agentMemoryNoteForThread", (it) => {
  it.effect("reads markdown notes from the thread's scopes only", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const stateDir = yield* fileSystem.makeTempDirectoryScoped();
      const write = (scope: string, name: string, text: string) =>
        Effect.gen(function* () {
          const dir = path.join(stateDir, "drive", scope, "memory");
          yield* fileSystem.makeDirectory(dir, { recursive: true });
          yield* fileSystem.writeFileString(path.join(dir, name), text);
        });

      expect(
        yield* agentMemoryNoteForThread({ stateDir, projectId: "p1", threadIds: ["t1"] }),
      ).toBe("");

      yield* write("personal", "rules.md", "Always run the linter.");
      yield* write("project-p1", "stack.md", "This project uses Effect.");
      yield* write("project-p2", "other.md", "Not for this thread.");
      yield* write("captain-t0", "brief.md", "Captain brief.");
      yield* write("personal", "notes.txt", "Not markdown.");

      const note = yield* agentMemoryNoteForThread({
        stateDir,
        projectId: "p1",
        threadIds: ["t1", "t0"],
      });
      expect(note).toContain("Always run the linter.");
      expect(note).toContain("This project uses Effect.");
      expect(note).toContain("Captain brief.");
      expect(note).not.toContain("Not for this thread.");
      expect(note).not.toContain("Not markdown.");
      // Only Captain folders that exist are offered to write to.
      expect(note).toContain(path.join(stateDir, "drive", "captain-t0", "memory"));
      expect(note).not.toContain("captain-t1");
    }).pipe(Effect.scoped),
  );
});
