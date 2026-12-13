import { describe, expect, it } from "vite-plus/test";

import { threadDriveScope } from "./threadDriveScope";

const base = {
  environmentId: "env",
  threadId: "crew",
  parentThreadId: null,
  rootThreadId: "crew",
  projectId: "proj 1",
  captainKeys: new Set<string>(),
};

describe("threadDriveScope", () => {
  it("reads a Captain's own drive", () => {
    expect(threadDriveScope({ ...base, captainKeys: new Set(["env:crew"]) })).toBe("captain-crew");
  });

  it("reads the drive of the Captain that delegated to a crew thread", () => {
    expect(
      threadDriveScope({ ...base, parentThreadId: "lead", captainKeys: new Set(["env:lead"]) }),
    ).toBe("captain-lead");
    expect(
      threadDriveScope({ ...base, rootThreadId: "lead", captainKeys: new Set(["env:lead"]) }),
    ).toBe("captain-lead");
  });

  it("falls back to the project drive, and ignores Captains elsewhere", () => {
    expect(threadDriveScope({ ...base, captainKeys: new Set(["other:crew"]) })).toBe(
      "project-proj_1",
    );
    expect(threadDriveScope({ ...base, projectId: null })).toBeNull();
  });
});
