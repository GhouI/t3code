import { describe, expect, it } from "vite-plus/test";

import { matchDriveMentionFiles, threadDriveScopes } from "./driveMentions.logic";

const listing = (scope: string, files: ReadonlyArray<[string, string]>) => ({
  scope,
  scopeLabel: scope,
  path: `/state/drive/${scope}`,
  files: files.map(([path, updatedAt]) => ({ path, updatedAt, byteLength: 1 })),
});

describe("drive mentions", () => {
  it("lists the thread's Captain, project, personal and workspace drives", () => {
    expect(threadDriveScopes({ projectId: "p1", captainThreadIds: ["t1", "c1"] })).toEqual([
      "captain-t1",
      "captain-c1",
      "personal-project-p1",
      "project-p1",
      "personal",
      "workspace",
    ]);
  });

  it("ranks name matches before path matches, then newest, with absolute paths", () => {
    const matches = matchDriveMentionFiles(
      [
        listing("personal", [
          ["notes/spec.md", "2026-01-01T00:00:00.000Z"],
          ["spec-old.md", "2026-01-02T00:00:00.000Z"],
        ]),
        listing("workspace", [["specs/readme.md", "2026-03-01T00:00:00.000Z"]]),
      ],
      "spec",
    );
    expect(matches.map((file) => file.absolutePath)).toEqual([
      "/state/drive/personal/spec-old.md",
      "/state/drive/personal/notes/spec.md",
      "/state/drive/workspace/specs/readme.md",
    ]);
  });

  it("offers the newest few files before anything is typed", () => {
    const files = Array.from(
      { length: 6 },
      (_, index) => [`f${index}.md`, `2026-01-0${index + 1}T00:00:00.000Z`] as [string, string],
    );
    expect(
      matchDriveMentionFiles([listing("personal", files)], "").map((file) => file.name),
    ).toEqual(["f5.md", "f4.md", "f3.md", "f2.md"]);
  });
});
