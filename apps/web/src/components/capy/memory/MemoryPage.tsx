import {
  AGENT_MEMORY_MAX_BYTES,
  DRIVE_MEMORY_FOLDER,
  PERSONAL_DRIVE_SCOPE,
  selectAgentMemories,
  type DriveFile,
  type EnvironmentId,
} from "@t3tools/contracts";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { useGT } from "gt-react";
import { BotIcon, BrainIcon, PlusIcon, SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { RegistryContext } from "@effect/atom-react";
import { useContext, useState, type CSSProperties } from "react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "../../../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../../../state/environments";
import { useEnvironmentQuery } from "../../../state/query";
import { cn } from "../../../lib/utils";
import { Switch } from "../../ui/switch";
import { CapyTextButton } from "../CapyListKit";
import { DriveRadioMenu } from "../drive/DriveMenu";
import {
  CapyGroup,
  CapyIconButton,
  CapyPageHeader,
  CapyPageShell,
  CapySegmented,
} from "../CapyPage";
import { DriveAge, DRIVE_TABLE_HEAD_CLASS } from "../drive/DriveTable";
import { SharedTooltipTrigger } from "../../ui/shared-tooltip";
import { type DriveScopeRow, useDriveScopes } from "../drive/driveScopes";
import { driveListFiles, driveSummary } from "../drive/driveState";
import { MemoryEditor, type MemorySelection } from "./MemoryEditor";
import { parseMemoryNote } from "./memoryNotes";

type MemoryView = "all" | "everywhere" | "projects";
type MemorySort = "updated" | "title";

// One spelling of the list input, so a save can refresh the exact query each group reads.
const memoryListInput = (scope: string) => ({
  scope,
  prefix: DRIVE_MEMORY_FOLDER,
  includeText: true,
});

const MEMORY_COLUMNS: CSSProperties = {
  gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1.6fr) minmax(5.5rem,auto)",
};

/** Capy's Memory: durable notes agents keep across threads, everywhere or per project. */
export function MemoryPage() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const { rows, summary } = useDriveScopes(environmentId);
  const [view, setView] = useState<MemoryView>("all");
  const [sort, setSort] = useState<MemorySort>("updated");
  const [searchOpen, setSearchOpen] = useState(false);
  const [text, setText] = useState("");
  const [selection, setSelection] = useState<MemorySelection | null>(null);
  const registry = useContext(RegistryContext);

  const memoryScopes = rows.filter(
    (row) =>
      (row.kind === "personal" && view !== "projects") ||
      (row.kind === "project" && view !== "everywhere") ||
      (row.kind === "captain" && view === "all"),
  );
  const personalMemories = useEnvironmentQuery(
    environmentId === null
      ? null
      : driveListFiles({ environmentId, input: memoryListInput(PERSONAL_DRIVE_SCOPE) }),
  );
  const writableScopes = rows.filter((row) => row.kind === "personal" || row.kind === "project");

  return (
    <CapyPageShell>
      <CapyPageHeader
        title={gt`Memory`}
        actions={
          <>
            <CapyIconButton
              label={gt`Search memories`}
              icon={SearchIcon}
              active={searchOpen}
              onClick={() => setSearchOpen((value) => !value)}
            />
            <DriveRadioMenu<MemorySort>
              label={gt`Display options`}
              icon={SlidersHorizontalIcon}
              heading={gt`Ordering`}
              value={sort}
              options={[
                { value: "updated", label: gt`Updated at` },
                { value: "title", label: gt`Alphabetical` },
              ]}
              onChange={setSort}
            />
            <CapyIconButton
              label={gt`New memory`}
              icon={PlusIcon}
              onClick={() => setSelection({ kind: "new" })}
            />
          </>
        }
      />
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col overflow-y-auto px-4 pt-2 pb-6",
            selection ? "w-1/2 shrink-0 border-r border-border" : "flex-1",
          )}
        >
          <div className="flex flex-col gap-2 pb-2">
            <CapySegmented<MemoryView>
              value={view}
              onChange={setView}
              options={[
                { value: "all", label: gt({ context: "memory filter" })`All` },
                { value: "everywhere", label: gt`Everywhere` },
                { value: "projects", label: gt`Projects` },
              ]}
            />
            {searchOpen ? (
              <input
                autoFocus
                value={text}
                onChange={(event) => setText(event.currentTarget.value)}
                placeholder={gt`Search memories`}
                className="h-8 rounded-md border border-border bg-card px-3 text-ui outline-none focus:ring-1 focus:ring-ring focus:ring-inset"
              />
            ) : null}
            {environmentId === null ? null : (
              <MemorySharingNote environmentId={environmentId} rootPath={summary?.rootPath} />
            )}
          </div>
          <div className={DRIVE_TABLE_HEAD_CLASS} style={MEMORY_COLUMNS}>
            <span>{gt`Title`}</span>
            <span>{gt`When this applies`}</span>
            <span>{gt({ context: "memory table column" })`Updated`}</span>
          </div>
          {environmentId === null ? null : (
            <div className="peer flex flex-col gap-1.5">
              {memoryScopes.map((row) => (
                <MemoryScopeGroup
                  key={row.scope}
                  environmentId={environmentId}
                  row={row}
                  needle={text.trim().toLowerCase()}
                  sort={sort}
                  selection={selection}
                  onSelect={setSelection}
                  personalFiles={
                    row.kind === "personal" ? [] : (personalMemories.data?.files ?? [])
                  }
                />
              ))}
            </div>
          )}
          {environmentId === null ? null : (
            <div className="hidden flex-col items-center gap-3 py-10 text-center peer-empty:flex">
              <BrainIcon aria-hidden className="size-5 text-muted-foreground" />
              <span className="text-ui font-medium text-foreground">{gt`No memories yet`}</span>
              <span className="max-w-sm text-xs text-muted-foreground">
                {gt`Tell T3 Code something you'd like it to remember, like standing rules or preferences, or ask a thread to save one here.`}
              </span>
              <CapyTextButton onClick={() => setSelection({ kind: "new" })}>
                <PlusIcon aria-hidden className="size-3.5" />
                {gt`New memory`}
              </CapyTextButton>
            </div>
          )}
        </div>
        {selection && environmentId !== null ? (
          <MemoryEditor
            key={selection.kind === "new" ? "new" : `${selection.scope}:${selection.path}`}
            environmentId={environmentId}
            selection={selection}
            scopes={writableScopes}
            onClose={() => setSelection(null)}
            onSaved={(next) => {
              registry.refresh(driveSummary({ environmentId, input: {} }));
              for (const row of writableScopes) {
                registry.refresh(
                  driveListFiles({ environmentId, input: memoryListInput(row.scope) }),
                );
              }
              setSelection(next);
            }}
          />
        ) : null}
      </div>
    </CapyPageShell>
  );
}

/** What agents get from this page, with the switch that turns it off. */
function MemorySharingNote({
  environmentId,
  rootPath,
}: {
  environmentId: EnvironmentId;
  rootPath: string | undefined;
}) {
  const gt = useGT();
  const sharing = useEnvironmentSettings(
    environmentId,
    (settings) => settings.shareMemoriesWithAgents,
  );
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  return (
    <div className="flex items-start gap-2.5 rounded-md bg-capy-section px-3 py-2.5 text-xs text-muted-foreground">
      <BotIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <p className="min-w-0 flex-1">
        {sharing
          ? gt`Agents receive these memories when a thread starts: Everywhere notes in every thread, a project's notes in its threads, and a Captain's notes in its crew. Newest first, up to ${{ limit: formatBytes(AGENT_MEMORY_MAX_BYTES) }}; older ones are listed by path. Agents can save new memories as markdown files in the memory folder of a drive under ${{ path: rootPath ?? "" }}.`
          : gt`Agents don't receive memories. They can still open these files if a prompt points to them, under ${{ path: rootPath ?? "" }}.`}
      </p>
      <label className="flex shrink-0 items-center gap-2 font-medium text-foreground">
        {gt`Share with agents`}
        <Switch
          size="sm"
          checked={sharing}
          onCheckedChange={(checked) => updateSettings({ shareMemoriesWithAgents: checked })}
        />
      </label>
    </div>
  );
}

function MemoryScopeGroup({
  environmentId,
  row,
  needle,
  sort,
  selection,
  onSelect,
  personalFiles,
}: {
  environmentId: EnvironmentId;
  row: DriveScopeRow;
  needle: string;
  sort: MemorySort;
  selection: MemorySelection | null;
  onSelect: (selection: MemorySelection) => void;
  /** Everywhere notes, which share the size budget with this scope's in its threads. */
  personalFiles: ReadonlyArray<DriveFile>;
}) {
  const gt = useGT();
  const sharing = useEnvironmentSettings(
    environmentId,
    (settings) => settings.shareMemoriesWithAgents,
  );
  const query = useEnvironmentQuery(
    row.fileCount === 0
      ? null
      : driveListFiles({
          environmentId,
          input: memoryListInput(row.scope),
        }),
  );
  const notes = (query.data?.files ?? [])
    .filter((file: DriveFile) => file.path.endsWith(".md"))
    .map((file) => ({
      file,
      note: parseMemoryNote(
        file.text ?? "",
        file.path.slice(DRIVE_MEMORY_FOLDER.length + 1, -3).replaceAll("-", " "),
      ),
    }))
    .filter(({ note }) =>
      needle === ""
        ? true
        : `${note.title}\n${note.description}\n${note.body}`.toLowerCase().includes(needle),
    )
    .toSorted((a, b) =>
      sort === "title"
        ? a.note.title.localeCompare(b.note.title)
        : b.file.updatedAt.localeCompare(a.file.updatedAt),
    );
  if (notes.length === 0) return null;
  const asMemory = (scope: string) => (file: DriveFile) => ({
    scope,
    path: file.path,
    updatedAt: file.updatedAt,
    text: file.text ?? "",
  });
  const { omitted } = selectAgentMemories([
    ...personalFiles
      .filter((file) => file.path.endsWith(".md"))
      .map(asMemory(PERSONAL_DRIVE_SCOPE)),
    ...(query.data?.files ?? [])
      .filter((file) => file.path.endsWith(".md"))
      .map(asMemory(row.scope)),
  ]);
  const pathOnly = new Set(
    omitted.filter((memory) => memory.scope === row.scope).map((memory) => memory.path),
  );
  return (
    <CapyGroup title={row.kind === "personal" ? gt`Everywhere` : row.label} count={notes.length}>
      {notes.map(({ file, note }) => {
        const selected =
          selection?.kind === "existing" &&
          selection.scope === row.scope &&
          selection.path === file.path;
        return (
          <button
            key={file.path}
            type="button"
            onClick={() => onSelect({ kind: "existing", scope: row.scope, path: file.path })}
            className={cn(
              "grid h-11 w-full min-w-0 items-center gap-4 rounded-md px-2 pl-7 text-left text-ui outline-hidden hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset",
              selected && "bg-accent",
            )}
            style={MEMORY_COLUMNS}
          >
            <span className="truncate font-medium text-foreground">{note.title}</span>
            <span className="truncate text-xs text-muted-foreground">
              {note.description || note.body.split("\n").find((line) => line.trim() !== "")}
            </span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <DriveAge timestamp={file.updatedAt} />
              {sharing && pathOnly.has(file.path) ? (
                <SharedTooltipTrigger
                  label={gt`Newer memories fill the size limit, so agents get this one's path, not its text.`}
                  render={<span className="rounded-full border border-input px-1.5 text-2xs" />}
                >
                  {gt`Path only`}
                </SharedTooltipTrigger>
              ) : null}
            </span>
          </button>
        );
      })}
    </CapyGroup>
  );
}
