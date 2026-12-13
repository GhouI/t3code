import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";
import { useState } from "react";

import { setThreadCaptain, useCaptains } from "../../capy/captains";
import {
  CAPTAIN_AVATAR_COLORS,
  CAPTAIN_NAME_SUGGESTIONS,
  captainBrief,
  openCaptainDialog,
  useCaptainDialogStore,
  usePendingCaptainsStore,
  type CaptainDialogState,
} from "../../capy/captainsStore";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { cn } from "../../lib/utils";
import { readThreadShell } from "../../state/entities";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { CaptainAvatar } from "./CaptainAvatar";

/** The one Captain dialog: start a new Captain, promote a thread, or rename and re-avatar one. */
export function CaptainDialog() {
  const dialog = useCaptainDialogStore((state) => state.dialog);
  if (dialog === null) return null;
  const key = dialog.mode === "new" ? "new" : `${dialog.mode}:${scopedThreadKey(dialog.ref)}`;
  return <CaptainDialogBody key={key} dialog={dialog} />;
}

function CaptainDialogBody({ dialog }: { dialog: CaptainDialogState }) {
  const gt = useGT();
  const captains = useCaptains();
  const existing =
    dialog.mode === "new"
      ? null
      : (captains.find((captain) => captain.key === scopedThreadKey(dialog.ref)) ?? null);
  const [name, setName] = useState(
    () =>
      existing?.name ??
      CAPTAIN_NAME_SUGGESTIONS[captains.length % CAPTAIN_NAME_SUGGESTIONS.length]!,
  );
  const [avatar, setAvatar] = useState(
    () => existing?.avatar ?? captains.length % CAPTAIN_AVATAR_COLORS.length,
  );
  const { handleNewThread, defaultProjectRef } = useHandleNewThread();
  const promotePending = usePendingCaptainsStore((state) => state.promote);
  const [busy, setBusy] = useState(false);
  const close = () => openCaptainDialog(null);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (dialog.mode === "new") {
      if (!defaultProjectRef) return;
      setBusy(true);
      // A promise chain, not try/finally: the React Compiler cannot compile finally blocks.
      const started = await handleNewThread(defaultProjectRef, {
        prompt: captainBrief(trimmed),
      }).catch((error: unknown) => {
        console.error("Could not start the Captain's thread.", error);
        return null;
      });
      setBusy(false);
      if (!started) return;
      const ref = scopeThreadRef(defaultProjectRef.environmentId, started.threadId);
      // The server learns the Captain once its first message creates the thread.
      promotePending(scopedThreadKey(ref), {
        environmentId: ref.environmentId,
        threadId: ref.threadId,
        draftId: started.draftId,
        name: trimmed,
        avatar,
        createdAt: new Date().toISOString(),
      });
      close();
      return;
    }
    if (readThreadShell(dialog.ref) === null && existing !== null) {
      const { key: _key, ref: _ref, shell: _shell, crew: _crew, ...profile } = existing;
      promotePending(existing.key, { ...profile, name: trimmed, avatar });
      close();
      return;
    }
    setBusy(true);
    const saved = await setThreadCaptain(dialog.ref, { name: trimmed, avatar });
    setBusy(false);
    if (saved) close();
  };

  const promoting = dialog.mode === "promote" && existing === null;
  const title =
    dialog.mode === "new" ? gt`New Captain` : promoting ? gt`Make Captain` : gt`Edit Captain`;
  const action =
    dialog.mode === "new" ? gt`Create Captain` : promoting ? gt`Make Captain` : gt`Save`;
  const blocked = dialog.mode === "new" && !defaultProjectRef;

  return (
    <Dialog open onOpenChange={(open) => (open ? null : close())}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {gt`A Captain is a long-running lead thread. It plans the work, hands each task to a crew thread, reviews what comes back, and reports to you here.`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <CaptainAvatar name={name} avatar={avatar} className="size-12 text-lg" />
              <Input
                autoFocus
                aria-label={gt`Captain name`}
                value={name}
                maxLength={40}
                onChange={(event) => setName(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void submit();
                }}
              />
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={gt`Avatar color`}>
              {CAPTAIN_AVATAR_COLORS.map(([background], index) => (
                <button
                  key={background}
                  type="button"
                  role="radio"
                  aria-checked={avatar === index}
                  aria-label={gt`Color ${{ index: index + 1 }}`}
                  onClick={() => setAvatar(index)}
                  className={cn(
                    "size-7 rounded-md ring-offset-2 ring-offset-popover",
                    avatar === index && "ring-2 ring-ring",
                  )}
                  style={{ background }}
                />
              ))}
            </div>
            {blocked ? (
              <p className="text-sm text-muted-foreground">
                {gt`Add a project first. A Captain works in one project.`}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {gt`Cancel`}
          </Button>
          <Button disabled={busy || !name.trim() || blocked} onClick={() => void submit()}>
            {action}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
