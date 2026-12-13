import "~/index.css";

import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import type { RightPanelSurface } from "~/rightPanelStore";
import { act, render } from "../../test/render";
import {
  RightPanelTabs,
  type RightPanelSplitGroupProps,
  type RightPanelTabsProps,
} from "./RightPanelTabs";

const OVERVIEW: RightPanelSurface = { id: "overview", kind: "overview" };
const DIFF: RightPanelSurface = { id: "diff", kind: "diff" };
const ISSUES: RightPanelSurface = { id: "issues", kind: "issues" };

function panel(overrides: Partial<RightPanelTabsProps>) {
  const noop = () => {};
  const props: RightPanelTabsProps = {
    mode: "inline",
    keybindings: [],
    getShortcutContext: () => ({
      terminalFocus: false,
      terminalOpen: false,
      previewFocus: false,
      previewOpen: true,
      isWeb: true,
      isDesktop: false,
    }),
    surfaces: [OVERVIEW, DIFF],
    environmentId: EnvironmentId.make("environment-local"),
    activeSurfaceId: OVERVIEW.id,
    pendingSurfaceIds: new Set(),
    previewSessions: {},
    desktopByTabId: {},
    terminalLabelsById: new Map(),
    onActivate: noop,
    onCloseSurface: noop,
    onCloseSelectedSurfaces: noop,
    onCloseOtherSurfaces: noop,
    onCloseSurfacesToRight: noop,
    onCloseAllSurfaces: noop,
    onCopyFilePath: noop,
    onAddBrowser: noop,
    onAddBrowserInProfile: noop,
    onAddTerminal: noop,
    onAddDiff: noop,
    onAddFiles: noop,
    onAddPullRequest: noop,
    onAddPullRequests: noop,
    onAddDevice: noop,
    onAddOverview: noop,
    onAddIssues: noop,
    browserAvailable: false,
    terminalAvailable: true,
    diffAvailable: true,
    filesAvailable: true,
    pullRequestAvailable: false,
    pullRequestsAvailable: false,
    deviceAvailable: true,
    children: <div data-testid="upper-content" />,
    ...overrides,
  };
  return <RightPanelTabs {...props} />;
}

function splitGroup(overrides: Partial<RightPanelSplitGroupProps>): RightPanelSplitGroupProps {
  const noop = () => {};
  return {
    surfaces: [ISSUES],
    activeSurfaceId: ISSUES.id,
    ratio: 0.5,
    content: <div data-testid="lower-content" />,
    onRatioChange: noop,
    onFocus: noop,
    onMoveUp: noop,
    onUnsplit: noop,
    ...overrides,
  };
}

describe("right panel split", () => {
  it("shows the lower group's own tabs and content, and merges it back up", async () => {
    const onUnsplit = vi.fn();
    const onRatioChange = vi.fn();
    await using screen = await render(panel({ split: splitGroup({ onUnsplit, onRatioChange }) }));
    expect(screen.getByTestId("upper-content").element()).toBeTruthy();
    expect(screen.getByTestId("lower-content").element()).toBeTruthy();
    const lowerBar = screen.container.querySelector("[data-right-panel-lower-tabbar]")!;
    expect(lowerBar.textContent).toContain("Issues");

    const divider = screen.getByRole("separator", { name: "Resize panes" }).element();
    await act(async () => {
      divider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(onRatioChange).toHaveBeenCalledWith(0.55);

    await act(async () => {
      (
        screen.getByRole("button", { name: "Merge into upper pane" }).element() as HTMLElement
      ).click();
    });
    expect(onUnsplit).toHaveBeenCalled();
  });
});
