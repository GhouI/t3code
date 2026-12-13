import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ScopedThreadRef,
  type ThreadCaptain,
  type ThreadId,
} from "@t3tools/contracts";
import { useEffect } from "react";

import { useComposerDraftStore } from "../composerDraftStore";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useAllEnvironmentShellsBootstrapped, useQuietThreadShells } from "../state/entities";
import { readEnvironmentScope } from "../state/session";
import { threadEnvironment } from "../state/threads";
import { captainKey, captainOf, crewByCaptain } from "./captains.logic";
import { type CaptainProfile, usePendingCaptainsStore } from "./captainsStore";

export interface CaptainEntry extends CaptainProfile {
  readonly key: string;
  readonly ref: ScopedThreadRef;
  /** Null until the Captain's first message creates its thread. */
  readonly shell: EnvironmentThreadShell | null;
  readonly crew: ReadonlyArray<EnvironmentThreadShell>;
}

const NO_CREW: ReadonlyArray<EnvironmentThreadShell> = [];
const PENDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Makes a thread a Captain, or returns it to the thread list with `null`. */
export async function setThreadCaptain(ref: ScopedThreadRef, captain: ThreadCaptain | null) {
  if (!readEnvironmentScope(ref.environmentId, AuthOrchestrationOperateScope)) return false;
  const result = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.setCaptain,
    { environmentId: ref.environmentId, input: { threadId: ref.threadId, captain } },
    { label: "capy:captain:set", reportFailure: true },
  );
  return result._tag === "Success";
}

/** Every Captain: the server's, then new ones whose thread does not exist yet. */
export function useCaptains(): ReadonlyArray<CaptainEntry> {
  const shells = useQuietThreadShells();
  const pending = usePendingCaptainsStore((state) => state.captains);
  const crews = crewByCaptain(shells);
  const entries = new Map<string, CaptainEntry>();
  for (const shell of shells) {
    const captain = captainOf(shell);
    if (!captain || shell.archivedAt !== null || shell.deletedAt !== null) continue;
    const key = captainKey(shell);
    entries.set(key, {
      key,
      ref: scopeThreadRef(shell.environmentId, shell.id),
      environmentId: shell.environmentId,
      threadId: shell.id,
      name: captain.name,
      avatar: captain.avatar,
      createdAt: shell.createdAt,
      shell,
      crew: crews.get(key) ?? NO_CREW,
    });
  }
  const shellByKey = new Map(shells.map((shell) => [captainKey(shell), shell] as const));
  for (const [key, profile] of Object.entries(pending)) {
    const shell = shellByKey.get(key) ?? null;
    if (entries.has(key) || shell?.archivedAt) continue;
    entries.set(key, {
      ...profile,
      key,
      ref: scopeThreadRef(profile.environmentId as EnvironmentId, profile.threadId as ThreadId),
      shell,
      crew: NO_CREW,
    });
  }
  return [...entries.values()].toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
}

const syncing = new Set<string>();

/**
 * Hands Captains this browser keeps to the server once their thread exists, then forgets them.
 * Covers a new Captain's first send and Captains kept here before the server knew Captains.
 */
export function useCaptainsSync() {
  const shells = useQuietThreadShells();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const pending = usePendingCaptainsStore((state) => state.captains);
  const drafts = useComposerDraftStore((state) => state.draftThreadsByThreadKey);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes this browser's Captains to the server once their threads exist there
  useEffect(() => {
    if (!bootstrapped) return;
    const { dismiss } = usePendingCaptainsStore.getState();
    const shellByKey = new Map(shells.map((shell) => [captainKey(shell), shell] as const));
    for (const [key, profile] of Object.entries(pending)) {
      const shell = shellByKey.get(key);
      if (shell === undefined) {
        const draftAlive = profile.draftId !== undefined && drafts[profile.draftId] !== undefined;
        const stale = Date.now() - Date.parse(profile.createdAt) > PENDING_TTL_MS;
        if (!draftAlive && stale) dismiss(key);
        continue;
      }
      if (captainOf(shell) || shell.archivedAt !== null) {
        dismiss(key);
        continue;
      }
      if (syncing.has(key)) continue;
      syncing.add(key);
      void setThreadCaptain(scopeThreadRef(shell.environmentId, shell.id), {
        name: profile.name.trim().slice(0, 40) || "Captain",
        avatar: Math.abs(Math.trunc(profile.avatar)) % 64,
      }).then((saved) => {
        syncing.delete(key);
        if (saved) dismiss(key);
      });
    }
  }, [bootstrapped, shells, pending, drafts]);
}
