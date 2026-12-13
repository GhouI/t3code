import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { usePreviewPanelInlineSize } from "../../hooks/usePreviewPanelInlineSize";
import {
  type RightPanelSurface,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../../rightPanelStore";
import { RightPanelSheet } from "../RightPanelSheet";
import {
  RightPanelTabs,
  type RightPanelSplitGroupProps,
  type RightPanelTabsProps,
} from "../RightPanelTabs";

type ChatRightPanelProps = Omit<
  RightPanelTabsProps,
  "mode" | "inlineSize" | "maximized" | "split" | "onSplitDown"
> & {
  readonly sheet: boolean;
  readonly maximized: boolean;
  readonly workspaceLayoutElement: HTMLElement | null;
  readonly widthStorageKey: string;
  readonly sheetAnimationDurationMs: number;
  readonly onCloseSheet: () => void;
  readonly threadRef: ScopedThreadRef;
  /** The content of a tab in the lower group of a split panel. */
  readonly renderLowerSurface: (surface: RightPanelSurface) => ReactNode;
};

/**
 * The right panel, inline beside the chat column or as a sheet on narrow
 * layouts. Its width follows a resize drag every frame, so the width state
 * lives here rather than in ChatView. A split panel shows a second tab group below.
 */
export function ChatRightPanel(props: ChatRightPanelProps) {
  const {
    sheet,
    workspaceLayoutElement,
    widthStorageKey,
    sheetAnimationDurationMs,
    onCloseSheet,
    maximized,
    layoutControls,
    threadRef,
    renderLowerSurface,
    ...tabs
  } = props;
  const inlineSize = usePreviewPanelInlineSize({
    container: workspaceLayoutElement,
    widthStorageKey,
  });
  const savedSplit = useRightPanelStore(
    (state) => selectThreadRightPanelState(state.byThreadKey, threadRef).split,
  );
  const lowerIds = new Set(savedSplit?.surfaceIds ?? []);
  const lower = tabs.surfaces.filter((surface) => lowerIds.has(surface.id));
  const upper = tabs.surfaces.filter((surface) => !lowerIds.has(surface.id));
  const lowerActive = lower.find((surface) => surface.id === savedSplit?.activeSurfaceId);
  const split: RightPanelSplitGroupProps | undefined =
    savedSplit && lowerActive && upper.length > 0
      ? {
          surfaces: lower,
          activeSurfaceId: lowerActive.id,
          ratio: savedSplit.ratio,
          content: renderLowerSurface(lowerActive),
          onRatioChange: (ratio) => useRightPanelStore.getState().setSplitRatio(threadRef, ratio),
          onFocus: () => useRightPanelStore.getState().activateSurface(threadRef, lowerActive.id),
          onMoveUp: (surface) =>
            useRightPanelStore.getState().moveToTopGroup(threadRef, surface.id),
          onUnsplit: () => useRightPanelStore.getState().unsplit(threadRef),
        }
      : undefined;
  const onSplitDown = (surface: RightPanelSurface) =>
    useRightPanelStore.getState().splitDown(threadRef, surface.id);
  const grouped = { ...tabs, surfaces: split ? upper : tabs.surfaces, split, onSplitDown };
  if (!sheet) {
    return (
      <RightPanelTabs {...grouped} mode="inline" maximized={maximized} inlineSize={inlineSize} />
    );
  }
  return (
    <RightPanelSheet
      animationDurationMs={sheetAnimationDurationMs}
      open={tabs.open === true}
      onClose={onCloseSheet}
    >
      <RightPanelTabs
        {...grouped}
        mode="sheet"
        inlineSize={inlineSize}
        layoutControls={layoutControls}
      />
    </RightPanelSheet>
  );
}
