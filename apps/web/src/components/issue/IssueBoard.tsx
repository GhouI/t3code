import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import { issueWriteAccess } from "@t3tools/client-runtime/issue-presentation";
import type { IssueState } from "@t3tools/contracts";
import { T } from "gt-react";
import { MessageSquareIcon } from "lucide-react";
import { memo, useState, type DragEvent } from "react";

import { compactAge } from "~/capy/compactAge";
import { cn } from "~/lib/utils";
import { issueEnvironment } from "~/state/issues";
import { useEnvironmentQuery } from "~/state/query";
import { textDirection } from "~/textDirection";

import { CapyLabelPill } from "../capy/CapyListKit";
import { RelativeTime } from "../RelativeTime";
import { pullRequestLabelColor } from "../pullRequest/pullRequestList.logic";
import { PullRequestActorAvatar } from "../pullRequest/pullRequestPresentation";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { issueBoardColumns, issueBoardEntryKey, type IssueStatusGroup } from "./issueBoard.logic";
import { IssueStatusGlyph } from "./issuePresentation";
import type { IssueRowTarget } from "./IssueRow";
import { issuePanelReference } from "./useIssueIntentPrefetch";

function IssueCardImpl({
  entry,
  selected,
  showScope,
  onSelect,
  onIntent,
  onDragStart,
  onDragEnd,
}: {
  entry: EnvironmentIssueEntry;
  selected: boolean;
  showScope: boolean;
  onSelect: (entry: IssueRowTarget) => void;
  onIntent: (entry: IssueRowTarget | null) => void;
  onDragStart: (entry: EnvironmentIssueEntry) => void;
  onDragEnd: () => void;
}) {
  const labels = entry.labels.slice(0, 3);
  const assignees = entry.assignees.slice(0, 3);
  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/uri-list", entry.url);
        event.dataTransfer.setData("text/plain", entry.url);
        onDragStart(entry);
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "shrink-0 rounded-lg border bg-card shadow-capy-card [content-visibility:auto] [contain-intrinsic-block-size:96px]",
        selected ? "border-ring" : "border-border hover:border-input",
      )}
    >
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(entry)}
        onPointerEnter={() => onIntent(entry)}
        onPointerLeave={(event) => {
          if (event.currentTarget !== document.activeElement) onIntent(null);
        }}
        onFocus={() => onIntent(entry)}
        onBlur={(event) => {
          if (!event.currentTarget.matches(":hover")) onIntent(null);
        }}
        className="flex w-full cursor-pointer flex-col gap-2 rounded-lg p-3 text-left outline-hidden focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0 tabular-nums">{entry.displayKey}</span>
          {showScope ? <span className="min-w-0 truncate">{entry.scope}</span> : null}
          {assignees.length > 0 ? (
            <span className="ml-auto flex shrink-0 items-center -space-x-1">
              {assignees.map((assignee) => (
                <PullRequestActorAvatar
                  key={assignee.login}
                  actor={assignee}
                  className="ring-1 ring-card"
                />
              ))}
            </span>
          ) : null}
        </span>
        <span
          className="line-clamp-3 text-ui font-medium text-foreground"
          dir={textDirection(entry.title)}
        >
          {entry.title}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {labels.map((label) => (
            <CapyLabelPill
              key={label.name}
              name={label.name}
              color={pullRequestLabelColor(label.color)}
            />
          ))}
          {entry.labels.length > labels.length ? (
            <span className="tabular-nums">+{entry.labels.length - labels.length}</span>
          ) : null}
          <span className="ml-auto flex shrink-0 items-center gap-2.5">
            {entry.commentCount > 0 ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <MessageSquareIcon aria-hidden className="size-3" />
                {entry.commentCount}
              </span>
            ) : null}
            <SharedTooltipTrigger
              render={<span className="tabular-nums" />}
              label={<RelativeTime timestamp={entry.updatedAt} />}
            >
              {compactAge(entry.updatedAt)}
            </SharedTooltipTrigger>
          </span>
        </span>
      </button>
    </div>
  );
}

const IssueCard = memo(IssueCardImpl);

const sameState = (a: IssueState, b: IssueState) =>
  a.category === b.category && a.name.toLowerCase() === b.name.toLowerCase();

/**
 * Capy's issue board: a column per status in workflow order, cards stacked newest first. A card
 * dragged onto another column moves the issue to that state, where the tracker offers it.
 */
export function IssueBoard({
  groups,
  selectedKey,
  showScope,
  onSelect,
  onIntent,
  onMove,
}: {
  groups: ReadonlyArray<IssueStatusGroup>;
  /** `issueBoardEntryKey` of the issue open in the panel. */
  selectedKey: string | null;
  showScope: boolean;
  onSelect: (entry: IssueRowTarget) => void;
  onIntent: (entry: IssueRowTarget | null) => void;
  onMove: (entry: EnvironmentIssueEntry, state: IssueState) => void;
}) {
  const [dragging, setDragging] = useState<EnvironmentIssueEntry | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  // The states a card can move to come from its detail, which hovering it has usually read.
  const detail = useEnvironmentQuery(
    dragging === null
      ? null
      : issueEnvironment.detail({
          environmentId: dragging.environmentId,
          input: issuePanelReference(dragging),
        }),
  ).data;
  const canWrite = useAtomValue(
    issueEnvironment.setState.permissionAtom(dragging?.environmentId ?? null),
  );
  const moveTargets =
    dragging !== null && detail !== null ? issueWriteAccess(detail, canWrite).states : [];
  const columns = issueBoardColumns(groups, moveTargets);
  const draggingKey = dragging === null ? null : issueBoardEntryKey(dragging);
  const targetIn = (column: IssueStatusGroup) =>
    moveTargets.find((state) => sameState(state, column.state)) ?? null;

  const endDrag = () => {
    setDragging(null);
    setOverKey(null);
  };
  const dragOver = (event: DragEvent, column: IssueStatusGroup) => {
    if (dragging === null || targetIn(column) === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (overKey !== column.key) setOverKey(column.key);
  };
  const drop = (event: DragEvent, column: IssueStatusGroup) => {
    const target = targetIn(column);
    if (dragging === null || target === null) return;
    event.preventDefault();
    onMove(dragging, target);
    endDrag();
  };

  return (
    <div className="flex min-h-0 flex-1 gap-2 overflow-x-auto pb-2">
      {columns.map((column) => {
        const accepts = dragging !== null && targetIn(column) !== null;
        return (
          <section
            key={column.key}
            aria-label={column.title}
            onDragOver={(event) => dragOver(event, column)}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                setOverKey((key) => (key === column.key ? null : key));
            }}
            onDrop={(event) => drop(event, column)}
            className={cn(
              "flex w-72 shrink-0 flex-col rounded-lg bg-capy-section transition-opacity",
              dragging !== null &&
                !accepts &&
                !column.rows.some((row) => issueBoardEntryKey(row) === draggingKey)
                ? "opacity-60"
                : null,
              overKey === column.key && accepts ? "ring-1 ring-primary ring-inset" : null,
            )}
          >
            <header className="flex h-9 shrink-0 items-center gap-2 px-3 text-ui font-medium text-foreground">
              <IssueStatusGlyph state={column.state} />
              <span className="min-w-0 truncate">{column.title}</span>
              <span className="text-muted-foreground tabular-nums">{column.rows.length}</span>
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1.5 pb-1.5">
              {column.rows.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                  <T>No issues</T>
                </p>
              ) : (
                column.rows.map((row) => {
                  const key = issueBoardEntryKey(row);
                  return (
                    <IssueCard
                      key={key}
                      entry={row}
                      selected={key === selectedKey}
                      showScope={showScope}
                      onSelect={onSelect}
                      onIntent={onIntent}
                      onDragStart={setDragging}
                      onDragEnd={endDrag}
                    />
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
