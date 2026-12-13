import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { visibleThreadPullRequests } from "@t3tools/client-runtime/thread-pull-requests";
import type {
  DriveFile,
  EnvironmentId,
  PullRequestState,
  ScopedThreadRef,
  ThreadPullRequestLink,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ArrowUpRightIcon, ListIcon } from "lucide-react";
import { type MouseEvent, useState } from "react";

import { useAssetUrlState } from "~/assets/assetUrls";
import { useCaptains } from "~/capy/captains";
import { crewCaptainId } from "~/capy/captains.logic";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useRightPanelStore } from "~/rightPanelStore";
import { useProjects, useServerConfigs, useThreadShell } from "~/state/entities";
import {
  linkedThreadPullRequestReference,
  useSharedPullRequestSummary,
} from "~/state/pullRequests";
import { useEnvironmentQuery } from "~/state/query";

import { ThreadDetailsIssueRows } from "../../chat/ThreadDetailsIssueRows";
import { preloadPullRequestDetailPanel } from "../../chat/rightPanelSurfacePreload";
import { PullRequestRowGlyph } from "../../pullRequest/PullRequestListRow";
import { linkedPullRequestRowDetails } from "../../pullRequest/pullRequestList.logic";
import { PullRequestDiffStat } from "../../pullRequest/pullRequestPresentation";
import { useLinkedThreadPullRequest } from "../../ThreadStatusIndicators";
import { DriveFileIcon } from "../drive/DriveTable";
import { fileName, isImagePath, isMarkdownPath } from "../drive/driveFiles";
import { driveListFiles } from "../drive/driveState";
import { CaptainCrewSection } from "../CaptainCrew";
import { CapyPaneSection, CapyPaneSectionAction } from "./CapyPaneSection";
import { threadDriveScope } from "./threadDriveScope";

const VISIBLE_PULL_REQUESTS = 10;
const VISIBLE_DRIVE_FILES = 12;

const repositoryName = (repository: string) => repository.split("/").at(-1) ?? repository;

interface OverviewPullRequest {
  readonly url: string;
  readonly repository: string;
  readonly number: number;
  readonly title: string | null;
  readonly state: PullRequestState | null;
  readonly isDraft: boolean;
  readonly baseBranch: string | null;
  readonly headBranch: string | null;
  readonly additions: number;
  readonly deletions: number;
}

/** Capy's two-line pull request row: state, repo#number and title, then base ← head and size. */
function OverviewPullRequestRow({
  pullRequest,
  onOpen,
}: {
  pullRequest: OverviewPullRequest;
  onOpen: (event: MouseEvent<HTMLElement>) => void;
}) {
  const { state, baseBranch, headBranch } = pullRequest;
  return (
    <a
      href={pullRequest.url}
      onClick={onOpen}
      onPointerEnter={preloadPullRequestDetailPanel}
      onFocus={preloadPullRequestDetailPanel}
      className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left text-ui outline-none transition-colors duration-100 hover:bg-secondary focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex size-4 shrink-0 items-center justify-center">
          {state === null ? null : (
            <PullRequestRowGlyph state={state} isDraft={pullRequest.isDraft} />
          )}
        </span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {repositoryName(pullRequest.repository)}#{pullRequest.number}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">
          {pullRequest.title ?? pullRequest.repository}
        </span>
      </span>
      <span className="flex min-w-0 items-center gap-1.5 pl-6 text-xs text-muted-foreground">
        {baseBranch !== null && headBranch !== null ? (
          <span className="min-w-0 truncate tabular-nums">
            {baseBranch} ← {headBranch}
          </span>
        ) : null}
        <PullRequestDiffStat
          additions={pullRequest.additions}
          deletions={pullRequest.deletions}
          className="shrink-0"
        />
      </span>
    </a>
  );
}

function LinkedPullRequestRow({
  link,
  threadRef,
  projectId,
}: {
  link: ThreadPullRequestLink;
  threadRef: ScopedThreadRef;
  projectId: string | null;
}) {
  const projects = useProjects();
  const capabilities = useServerConfigs().get(threadRef.environmentId)?.environment.capabilities;
  const openPrLink = useOpenPrLink(threadRef);
  const reference =
    capabilities === undefined
      ? null
      : linkedThreadPullRequestReference(
          projects,
          threadRef.environmentId,
          projectId as Parameters<typeof linkedThreadPullRequestReference>[2],
          link,
        );
  const summary = useSharedPullRequestSummary(threadRef.environmentId, reference, {
    restoreDetail: true,
  });
  const snapshot = link.snapshot ?? null;
  const status = summary ?? snapshot;
  const { additions, deletions } = linkedPullRequestRowDetails(summary, snapshot);
  return (
    <OverviewPullRequestRow
      pullRequest={{
        url: link.url,
        repository: link.repository,
        number: link.number,
        title: status?.title ?? null,
        state: status?.state ?? null,
        isDraft: status?.isDraft ?? false,
        baseBranch: status?.baseBranch ?? null,
        headBranch: status?.headBranch ?? null,
        additions,
        deletions,
      }}
      onOpen={(event) => openPrLink(event, link.url, threadRef)}
    />
  );
}

/** A thread without linked pull requests can still have its branch's, from older servers. */
function BranchPullRequestRow({ threadRef }: { threadRef: ScopedThreadRef }) {
  const thread = useThreadShell(threadRef);
  const openPrLink = useOpenPrLink(threadRef);
  const fallback = thread?.linkedPullRequest ?? thread?.branchPullRequest ?? null;
  const status = useLinkedThreadPullRequest(
    threadRef.environmentId,
    thread?.linkedPullRequest,
    fallback !== null,
    undefined,
    thread?.branchPullRequest,
    thread?.projectId,
  );
  if (fallback === null) return null;
  const pr = status?.pr ?? null;
  return (
    <OverviewPullRequestRow
      pullRequest={{
        url: fallback.url,
        repository: fallback.repository,
        number: fallback.number,
        title: pr?.title ?? null,
        state: pr === null ? null : (pr.state as PullRequestState),
        isDraft: pr?.isDraft ?? false,
        baseBranch: pr?.baseRef ?? null,
        headBranch: pr?.headRef ?? null,
        additions: 0,
        deletions: 0,
      }}
      onOpen={(event) => openPrLink(event, fallback.url, threadRef)}
    />
  );
}

function DriveCard({
  environmentId,
  scope,
  scopePath,
  file,
}: {
  environmentId: EnvironmentId;
  scope: string;
  scopePath: string | null;
  file: DriveFile;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const image = useAssetUrlState(
    environmentId,
    scopePath !== null && isImagePath(file.path)
      ? { _tag: "draft-workspace-file", cwd: scopePath, path: file.path }
      : null,
    file.updatedAt,
  );
  const imageUrl = image._tag === "Success" ? image.url : null;
  const text = file.text?.slice(0, 600) ?? null;
  const [heading, ...body] = (text ?? "").split("\n");
  const open = () =>
    void navigate({
      to: "/drive/$environment/$scope",
      params: { environment: environmentId, scope },
      search: { file: file.path },
    });
  return (
    <article className="flex w-25 shrink-0 snap-start flex-col">
      <button
        type="button"
        onClick={open}
        aria-label={gt`Open ${{ name: fileName(file.path) }}`}
        className="relative flex aspect-3/4 w-full cursor-pointer flex-col overflow-clip rounded-md border border-border bg-card text-left shadow-capy-card outline-none transition-colors duration-100 hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {imageUrl ? (
          <img src={imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : text ? (
          <span
            aria-hidden
            className="absolute inset-0 overflow-hidden p-1.5 text-foreground mask-b-from-80%"
            style={{ fontSize: "0.5625rem", lineHeight: 1.35 }}
          >
            <span className="mb-1 block font-medium">
              {isMarkdownPath(file.path) ? heading?.replace(/^#+\s*/, "") : heading}
            </span>
            <span className="block whitespace-pre-wrap text-muted-foreground">
              {body.join("\n").trim()}
            </span>
          </span>
        ) : (
          <span className="flex size-full items-center justify-center">
            <DriveFileIcon path={file.path} className="size-5 text-muted-foreground" />
          </span>
        )}
      </button>
      <span className="truncate pt-1.5 text-2xs text-foreground">{fileName(file.path)}</span>
    </article>
  );
}

function OverviewDrive({
  threadRef,
  projectId,
  parentThreadId,
  rootThreadId,
}: {
  threadRef: ScopedThreadRef;
  projectId: string | null;
  parentThreadId: string | null;
  rootThreadId: string | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const captains = useCaptains();
  const scope = threadDriveScope({
    environmentId: threadRef.environmentId,
    threadId: threadRef.threadId,
    parentThreadId,
    rootThreadId,
    projectId,
    captainKeys: new Set(captains.map((captain) => captain.key)),
  });
  const environmentId = threadRef.environmentId;
  const listing = useEnvironmentQuery(
    scope === null ? null : driveListFiles({ environmentId, input: { scope, includeText: true } }),
  );
  if (scope === null) return null;
  const files = (listing.data?.files ?? []).toSorted((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
  return (
    <CapyPaneSection
      title={<T>Drive</T>}
      count={listing.data === null ? undefined : files.length}
      action={
        <CapyPaneSectionAction
          label={gt`Open in Drive`}
          onClick={() =>
            void navigate({
              to: "/drive/$environment/$scope",
              params: { environment: environmentId, scope },
              search: { file: undefined },
            })
          }
        >
          <ArrowUpRightIcon />
        </CapyPaneSectionAction>
      }
    >
      {files.length === 0 ? (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          {listing.data === null ? (
            <T>Loading files</T>
          ) : (
            <T>Files this thread's agents save to the drive show up here.</T>
          )}
        </p>
      ) : (
        <div className="flex snap-x scroll-px-2 gap-2.5 overflow-x-auto px-2 pt-1 pb-0.5">
          {files.slice(0, VISIBLE_DRIVE_FILES).map((file) => (
            <DriveCard
              key={file.path}
              environmentId={environmentId}
              scope={scope}
              scopePath={listing.data?.path ?? null}
              file={file}
            />
          ))}
        </div>
      )}
    </CapyPaneSection>
  );
}

/** The Overview tab: the thread's pull requests, issues and drive files at a glance. */
export function ThreadOverviewPanel({ threadRef }: { threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const thread = useThreadShell(threadRef);
  const [showAll, setShowAll] = useState(false);
  const links = visibleThreadPullRequests(thread?.pullRequests ?? []);
  const issues = thread?.issues ?? [];
  const hasBranchPullRequest =
    links.length === 0 && (thread?.linkedPullRequest ?? thread?.branchPullRequest ?? null) !== null;
  const shown = showAll ? links : links.slice(0, VISIBLE_PULL_REQUESTS);
  const hidden = links.length - shown.length;
  const projectId = thread?.projectId ?? null;
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      data-thread-overview={scopedThreadKey(threadRef)}
    >
      <div className="flex min-h-full flex-col gap-1 p-2">
        <CaptainCrewSection threadRef={threadRef} />
        <CapyPaneSection
          title={<T>Pull requests</T>}
          count={hasBranchPullRequest ? 1 : links.length}
          action={
            links.length > 0 ? (
              <CapyPaneSectionAction
                label={gt`Show linked items`}
                onClick={() => useRightPanelStore.getState().open(threadRef, "pull-requests")}
              >
                <ListIcon />
              </CapyPaneSectionAction>
            ) : null
          }
        >
          {shown.map((link) => (
            <LinkedPullRequestRow
              key={`${link.host}/${link.repository}#${link.number}`}
              link={link}
              threadRef={threadRef}
              projectId={projectId}
            />
          ))}
          {hasBranchPullRequest ? <BranchPullRequestRow threadRef={threadRef} /> : null}
          {links.length === 0 && !hasBranchPullRequest ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              <T>Pull requests the agent opens from this thread land here.</T>
            </p>
          ) : null}
          {hidden > 0 ? (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="mt-0.5 cursor-pointer self-start rounded-md px-2 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
            >
              {gt`Show ${{ count: hidden }} more`}
            </button>
          ) : null}
        </CapyPaneSection>
        {issues.length > 0 ? (
          <CapyPaneSection
            title={<T>Issues</T>}
            count={issues.length}
            action={
              <CapyPaneSectionAction
                label={gt`Open Issues tab`}
                onClick={() => useRightPanelStore.getState().open(threadRef, "issues")}
              >
                <ArrowUpRightIcon />
              </CapyPaneSectionAction>
            }
          >
            <ThreadDetailsIssueRows
              links={issues}
              threadRef={threadRef}
              compact={false}
              mountScope="linked-items"
            />
          </CapyPaneSection>
        ) : null}
        <OverviewDrive
          threadRef={threadRef}
          projectId={projectId}
          parentThreadId={thread === null ? null : crewCaptainId(thread)}
          rootThreadId={thread?.lineage.rootThreadId ?? null}
        />
      </div>
    </div>
  );
}
