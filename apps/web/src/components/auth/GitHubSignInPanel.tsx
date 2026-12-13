import type { AuthGitHubSignInPollResult, AuthGitHubSignInStartResult } from "@t3tools/contracts";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type GitHubSignInCode,
  githubVerificationLabel,
  runGitHubSignIn,
} from "@t3tools/client-runtime/github-sign-in";
import { msg, T, useGT, Var } from "gt-react";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { m } from "~/i18n/messages";

import { GitHubIcon } from "../Icons";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";

type Phase =
  | { readonly tag: "idle" }
  | { readonly tag: "starting" }
  | { readonly tag: "waiting"; readonly code: GitHubSignInCode }
  | { readonly tag: "redeeming"; readonly login: string }
  | { readonly tag: "not-allowed"; readonly login: string }
  | { readonly tag: "expired" }
  | { readonly tag: "denied" }
  | { readonly tag: "error"; readonly message: string };

export interface GitHubSignInPanelProps {
  readonly start: () => Promise<AuthGitHubSignInStartResult>;
  readonly poll: (flowId: string) => Promise<AuthGitHubSignInPollResult>;
  /** Redeems the one-time credential; rejects when the session could not start. */
  readonly redeem: (credential: string, login: string) => Promise<void>;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return thrownErrorMessage(error, m) ?? error.message;
  return m(msg("GitHub sign-in failed."));
}

export function GitHubSignInPanel({ start, poll, redeem }: GitHubSignInPanelProps) {
  const gt = useGT();
  const [phase, setPhase] = useState<Phase>({ tag: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    timeout: 1500,
    target: {
      target: "GitHub code",
      unavailableMessage: msg("Clipboard API is unavailable while copying the GitHub code."),
      failureMessage: msg("Failed to copy the GitHub code to the clipboard."),
    },
  });

  const signIn = () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ tag: "starting" });
    void runGitHubSignIn({
      start,
      poll,
      signal: controller.signal,
      onCode: (code) => setPhase({ tag: "waiting", code }),
    })
      .then(async (outcome): Promise<Phase | null> => {
        switch (outcome._tag) {
          case "Cancelled":
            return null;
          case "Expired":
            return { tag: "expired" };
          case "Denied":
            return { tag: "denied" };
          case "NotAllowed":
            return { tag: "not-allowed", login: outcome.login };
          case "SignedIn":
            setPhase({ tag: "redeeming", login: outcome.login });
            await redeem(outcome.credential, outcome.login);
            return null;
        }
      })
      .then(
        (next) => {
          if (next !== null && !controller.signal.aborted) setPhase(next);
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setPhase({ tag: "error", message: errorMessage(error) });
        },
      );
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops polling the server for GitHub's answer when the panel goes away
  useEffect(() => () => abortRef.current?.abort(), []);

  if (phase.tag === "waiting") {
    const { code } = phase;
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          <T>
            Open <Var>{githubVerificationLabel(code.verificationUri)}</Var> and enter this code:
          </T>
        </p>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-4 py-3">
          <span
            className="font-mono text-3xl font-semibold tracking-widest select-all"
            data-testid="github-user-code"
          >
            {code.userCode}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={gt`Copy code`}
            onClick={() => copyToClipboard(code.userCode, undefined)}
          >
            {isCopied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            render={<a href={code.verificationUri} target="_blank" rel="noreferrer noopener" />}
          >
            <ExternalLinkIcon />
            {gt`Open ${{ address: githubVerificationLabel(code.verificationUri) }}`}
          </Button>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner size="sm" />
            <T>Waiting for GitHub…</T>
          </span>
        </div>
      </div>
    );
  }

  if (phase.tag === "starting" || phase.tag === "redeeming") {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner size="md" />
        {phase.tag === "starting"
          ? gt`Asking GitHub for a sign-in code…`
          : gt`Signed in as @${{ login: phase.login }}. Starting your session…`}
      </div>
    );
  }

  const problem =
    phase.tag === "not-allowed"
      ? gt`@${{ login: phase.login }} isn't allowed on this server. Sign in with an allowed GitHub account, or ask the server's owner to add yours.`
      : phase.tag === "expired"
        ? gt`The code expired before sign-in finished. Get a new code to try again.`
        : phase.tag === "denied"
          ? gt`Sign-in was cancelled on GitHub.`
          : phase.tag === "error"
            ? phase.message
            : null;

  return (
    <div className="space-y-4">
      {problem !== null ? (
        <Alert variant={phase.tag === "error" || phase.tag === "not-allowed" ? "error" : "warning"}>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      <Button size="sm" onClick={signIn}>
        <GitHubIcon />
        {phase.tag === "idle"
          ? gt`Sign in with GitHub`
          : phase.tag === "expired"
            ? gt`Get a new code`
            : phase.tag === "not-allowed"
              ? gt`Try another account`
              : gt`Try again`}
      </Button>
    </div>
  );
}
