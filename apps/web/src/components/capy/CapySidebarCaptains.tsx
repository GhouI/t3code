import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { captainDriveScope } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  ArchiveIcon,
  ChevronRightIcon,
  EllipsisIcon,
  HardDriveIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  UserMinusIcon,
} from "lucide-react";
import { useState } from "react";
import * as Schema from "effect/Schema";

import {
  type CaptainEntry,
  setThreadCaptain,
  useCaptains,
  useCaptainsSync,
} from "../../capy/captains";
import { captainAttention, crewSummary } from "../../capy/captains.logic";
import {
  CAPTAINS_SHOW_CREW_KEY,
  openCaptainDialog,
  usePendingCaptainsStore,
} from "../../capy/captainsStore";
import { compactAge } from "../../capy/compactAge";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useThreadActions } from "../../hooks/useThreadActions";
import { useThreadRouteRef } from "../../hooks/useThreadRouteTarget";
import { cn } from "../../lib/utils";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { CaptainAvatar } from "./CaptainAvatar";
import { CaptainDialog } from "./CaptainDialog";
import { CrewStatusGlyph, useCaptainAttentionLabel } from "./CaptainCrew";

function CapySectionHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-1 pb-1" data-capy-section-header="">
      <span className="min-w-0 flex-1 truncate px-2 text-ui font-medium text-sidebar-foreground select-none">
        {title}
      </span>
      {children}
    </div>
  );
}

function CapySectionIconButton({
  label,
  onClick,
  children,
  ...rest
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
} & Omit<React.ComponentProps<"button">, "children">) {
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-(--sidebar-icon-color) hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none [&_svg]:size-3.5"
          {...rest}
        />
      }
      label={label}
    >
      {children}
    </SharedTooltipTrigger>
  );
}

function useOpenThread() {
  const navigate = useNavigate();
  return (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: thread.environmentId, threadId: thread.id },
    });
}

function CrewRow({ thread, active }: { thread: EnvironmentThreadShell; active: boolean }) {
  const openThread = useOpenThread();
  return (
    <button
      type="button"
      onClick={() => openThread(thread)}
      className={cn(
        "flex h-7 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        active ? "bg-sidebar-row-active" : "hover:bg-sidebar-row-hover",
      )}
    >
      <CrewStatusGlyph thread={thread} />
      <span className="min-w-0 flex-1 truncate text-sidebar-foreground">{thread.title}</span>
      <span className="shrink-0 text-sidebar-muted-foreground tabular-nums">
        {compactAge(thread.updatedAt)}
      </span>
    </button>
  );
}

function CaptainRow({ captain }: { captain: CaptainEntry }) {
  const gt = useGT();
  const navigate = useNavigate();
  const openThread = useOpenThread();
  const { shell, crew } = captain;
  const routeRef = useThreadRouteRef();
  const routeKey = routeRef === null ? null : scopedThreadKey(routeRef);
  const [expanded, setExpanded] = useState(false);
  const dismissPending = usePendingCaptainsStore((state) => state.dismiss);
  const { archiveThread } = useThreadActions();
  const attention = shell ? captainAttention(shell, crew) : null;
  const attentionLabel = useCaptainAttentionLabel(attention);
  const { total, working } = crewSummary(crew);
  const ownWorking = shell?.runtime != null;
  const subtitle = attentionLabel ?? (shell ? shell.title : gt`Waiting for its first assignment`);

  const open = () => {
    if (attention) return openThread(attention.thread);
    if (shell) return openThread(shell);
    if (captain.draftId) {
      void navigate({ to: "/draft/$draftId", params: { draftId: captain.draftId } });
    }
  };

  const returnToThreads = () => {
    dismissPending(captain.key);
    if (shell?.source.captain) void setThreadCaptain(captain.ref, null);
  };

  return (
    <div className="group/captain relative" data-captain-row={captain.key}>
      <div
        role="link"
        tabIndex={0}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === "Enter") open();
        }}
        className={cn(
          "flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          routeKey === captain.key ? "bg-sidebar-row-active" : "hover:bg-sidebar-row-hover",
          !shell && "opacity-70",
        )}
      >
        <CaptainAvatar
          name={captain.name}
          avatar={captain.avatar}
          unread={attention !== null}
          working={attention === null && (ownWorking || working > 0)}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex h-5 min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm leading-5 text-sidebar-foreground">
              {captain.name}
            </span>
            <span className="shrink-0 text-xs text-sidebar-muted-foreground tabular-nums group-hover/captain:opacity-0 group-has-data-popup-open/captain:opacity-0">
              {shell ? compactAge(shell.updatedAt) : null}
            </span>
          </span>
          <span
            className={cn(
              "truncate text-xs leading-4",
              attention ? "text-primary" : "text-sidebar-muted-foreground",
            )}
          >
            {subtitle}
          </span>
        </span>
      </div>
      {total > 0 ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="ms-10.5 flex h-6 items-center gap-1 rounded-md px-1 text-xs text-sidebar-muted-foreground outline-none hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <ChevronRightIcon
            className={cn("size-3 transition-transform", expanded && "rotate-90")}
          />
          <span className="tabular-nums">
            {working > 0 ? gt`${{ total }} crew · ${{ working }} working` : gt`${{ total }} crew`}
          </span>
        </button>
      ) : null}
      {expanded && total > 0 ? (
        <div className="ms-9 flex flex-col pb-1" data-captain-crew="">
          {crew.map((thread) => (
            <CrewRow
              key={thread.id}
              thread={thread}
              active={routeKey === `${thread.environmentId}:${thread.id}`}
            />
          ))}
        </div>
      ) : null}
      <Menu>
        <MenuTrigger
          render={
            <button
              type="button"
              aria-label={gt`Captain options`}
              className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-md text-sidebar-muted-foreground opacity-0 outline-none group-hover/captain:opacity-100 hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[popup-open]:opacity-100"
            />
          }
        >
          <EllipsisIcon className="size-4" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem onClick={() => openCaptainDialog({ mode: "edit", ref: captain.ref })}>
            <PencilIcon />
            {gt`Rename`}
          </MenuItem>
          <MenuItem onClick={() => openCaptainDialog({ mode: "edit", ref: captain.ref })}>
            <PaletteIcon />
            {gt`Change avatar`}
          </MenuItem>
          <MenuItem
            onClick={() =>
              void navigate({
                to: "/drive/$environment/$scope",
                params: {
                  environment: captain.environmentId,
                  scope: captainDriveScope(captain.threadId),
                },
              })
            }
          >
            <HardDriveIcon />
            {gt`Open Captain's Drive`}
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={returnToThreads}>
            <UserMinusIcon />
            {gt`Return to threads`}
          </MenuItem>
          <MenuItem disabled={!shell} onClick={() => void archiveThread(captain.ref)}>
            <ArchiveIcon />
            {gt`Archive`}
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
}

const StoredBoolean = Schema.Boolean;

/** The sidebar's Captains section: lead threads with their names, avatars and crews. */
export function CapySidebarCaptains() {
  const gt = useGT();
  useCaptainsSync();
  const captains = useCaptains();
  const [hidden, setHidden] = useLocalStorage("capy:sidebar:captains-hidden", false, StoredBoolean);
  const [showCrew, setShowCrew] = useLocalStorage(CAPTAINS_SHOW_CREW_KEY, false, StoredBoolean);

  return (
    <div
      className="hidden shrink-0 flex-col pt-5 pb-1 md:flex"
      style={{ paddingInline: "var(--sidebar-content-inset)" }}
    >
      <CapySectionHeader title={gt`Captains`}>
        <CapySectionIconButton
          label={gt`New Captain`}
          onClick={() => openCaptainDialog({ mode: "new" })}
        >
          <PlusIcon />
        </CapySectionIconButton>
        <Menu>
          <MenuTrigger
            render={
              <button
                type="button"
                aria-label={gt`Captains options`}
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-(--sidebar-icon-color) outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              />
            }
          >
            <EllipsisIcon className="size-3.5" />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuCheckboxItem checked={showCrew} onCheckedChange={setShowCrew}>
              {gt`Show crew in Threads`}
            </MenuCheckboxItem>
            <MenuSeparator />
            <MenuItem onClick={() => setHidden(!hidden)}>
              {hidden ? gt`Show Captains` : gt`Collapse Captains`}
            </MenuItem>
          </MenuPopup>
        </Menu>
      </CapySectionHeader>
      {hidden ? null : captains.length === 0 ? (
        <button
          type="button"
          onClick={() => openCaptainDialog({ mode: "new" })}
          className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-ui text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="flex size-8 items-center justify-center rounded-md border border-dashed border-sidebar-muted-foreground/40">
            <PlusIcon className="size-4" />
          </span>
          {gt`Add a Captain`}
        </button>
      ) : (
        captains.map((captain) => <CaptainRow key={captain.key} captain={captain} />)
      )}
      <CaptainDialog />
    </div>
  );
}
