import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { useClosedViewStore } from "./closedViewStore";
import {
  migratePersistedRightPanelState,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "./rightPanelStore";

const ref = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-A"));
const state = () => selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);
const ids = () => state().surfaces.map((surface) => surface.id);

beforeEach(() => {
  useClosedViewStore.setState({ entries: [] });
  useRightPanelStore.setState({
    byThreadKey: {},
    threadPanelVisibilityByThreadKey: {},
    terminalObservationsByThreadKey: {},
    userActionRevisionByThreadKey: {},
    closeRevisionByThreadKey: {},
  });
});

describe("right panel split", () => {
  it("moves a tab down, keeps each group's active tab, and closes with its last tab", () => {
    const store = useRightPanelStore.getState();
    store.open(ref, "overview");
    store.open(ref, "diff");
    store.open(ref, "issues");
    store.splitDown(ref, "diff");
    expect(state().split).toMatchObject({ surfaceIds: ["diff"], activeSurfaceId: "diff" });
    expect(state().activeSurfaceId).toBe("issues");

    // Focus is below, so a tab opened now lands there.
    store.open(ref, "files");
    expect(state().split?.surfaceIds).toEqual(["diff", "files"]);
    expect(state().split?.activeSurfaceId).toBe("files");
    expect(state().activeSurfaceId).toBe("issues");

    store.activateSurface(ref, "overview");
    expect(state().activeSurfaceId).toBe("overview");
    expect(state().split?.focused).toBeUndefined();
    store.open(ref, "subagents");
    expect(state().split?.surfaceIds).toEqual(["diff", "files"]);

    store.activateSurface(ref, "diff");
    expect(state().split?.activeSurfaceId).toBe("diff");
    expect(state().activeSurfaceId).toBe("subagents");

    store.closeSurfaces(ref, ["diff", "files"]);
    expect(state().split).toBeUndefined();
    expect(ids()).toEqual(["overview", "issues", "subagents"]);
    expect(useClosedViewStore.getState().entries).toHaveLength(2);
  });

  it("refuses to split the only tab and merges back when the top group empties", () => {
    const store = useRightPanelStore.getState();
    store.open(ref, "overview");
    store.splitDown(ref, "overview");
    expect(state().split).toBeUndefined();

    store.open(ref, "diff");
    store.splitDown(ref, "diff");
    store.closeSurface(ref, "overview");
    expect(state().split).toBeUndefined();
    expect(state().activeSurfaceId).toBe("diff");
  });

  it("moves a tab back up and clamps the divider", () => {
    const store = useRightPanelStore.getState();
    store.open(ref, "overview");
    store.open(ref, "diff");
    store.splitDown(ref, "diff");
    store.setSplitRatio(ref, 0.95);
    expect(state().split?.ratio).toBe(0.8);
    store.moveToTopGroup(ref, "diff");
    expect(state().split).toBeUndefined();
    expect(state().activeSurfaceId).toBe("diff");
  });

  it("keeps a valid saved split and drops one that names missing tabs", () => {
    const saved = (split: unknown) =>
      migratePersistedRightPanelState({
        byThreadKey: {
          "env-1:thread-A": {
            isOpen: true,
            activeSurfaceId: "overview",
            surfaces: [
              { id: "overview", kind: "overview" },
              { id: "diff", kind: "diff" },
            ],
            overviewOffered: true,
            split,
          },
        },
      }).byThreadKey["env-1:thread-A"];
    expect(saved({ surfaceIds: ["diff"], activeSurfaceId: "diff", ratio: 0.3 })).toMatchObject({
      overviewOffered: true,
      split: { surfaceIds: ["diff"], activeSurfaceId: "diff", ratio: 0.3 },
    });
    expect(saved({ surfaceIds: ["gone"], activeSurfaceId: "gone", ratio: 0.3 })?.split).toBe(
      undefined,
    );
    expect(saved({ surfaceIds: ["overview", "diff"], activeSurfaceId: "diff" })?.split).toBe(
      undefined,
    );
  });

  it("opens Overview once, and not again after it is closed", () => {
    const store = useRightPanelStore.getState();
    store.offerOverview(ref);
    expect(state()).toMatchObject({ isOpen: true, activeSurfaceId: "overview" });
    store.closeSurface(ref, "overview");
    store.offerOverview(ref);
    expect(ids()).toEqual([]);
    expect(state().overviewOffered).toBe(true);
  });

  it("adds Overview first without taking over a panel already in use", () => {
    const store = useRightPanelStore.getState();
    store.open(ref, "diff");
    store.offerOverview(ref);
    expect(ids()).toEqual(["overview", "diff"]);
    expect(state().activeSurfaceId).toBe("diff");
  });
});
