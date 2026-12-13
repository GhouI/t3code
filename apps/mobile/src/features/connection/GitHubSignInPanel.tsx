import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  type GitHubSignInCode,
  githubVerificationLabel,
  runGitHubSignIn,
} from "@t3tools/client-runtime/github-sign-in";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { msg, T, useGT, Var } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { m } from "../../i18n/messages";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { SourceControlIcon } from "../projects/SourceControlIcon";
import { pollGitHubSignIn, startGitHubSignIn } from "./githubSignIn";

type Phase =
  | { readonly tag: "idle" }
  | { readonly tag: "starting" }
  | { readonly tag: "waiting"; readonly code: GitHubSignInCode }
  | { readonly tag: "redeeming"; readonly login: string }
  | { readonly tag: "not-allowed"; readonly login: string }
  | { readonly tag: "expired" }
  | { readonly tag: "denied" }
  | { readonly tag: "error"; readonly message: string };

function errorMessage(error: unknown): string {
  if (error instanceof Error) return errorDisplayMessage(error, m) ?? error.message;
  return m(msg("GitHub sign-in failed."));
}

/**
 * Signs in with GitHub through `host`, which only lets in the GitHub accounts its owner allowed.
 * `redeem` pairs with the one-time credential and resolves to an error message, or null once
 * the environment is saved.
 */
export function GitHubSignInPanel({
  host,
  redeem,
}: {
  readonly host: string;
  readonly redeem: (credential: string) => Promise<string | null>;
}) {
  const gt = useGT();
  const [phase, setPhase] = useState<Phase>({ tag: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const signIn = () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ tag: "starting" });
    void runGitHubSignIn({
      start: () => startGitHubSignIn(host),
      poll: (flowId) => pollGitHubSignIn(host, flowId),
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
          case "SignedIn": {
            setPhase({ tag: "redeeming", login: outcome.login });
            const error = await redeem(outcome.credential);
            return error === null ? null : { tag: "error", message: error };
          }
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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops polling the host for GitHub's answer when the form goes away
  useEffect(() => () => abortRef.current?.abort(), []);

  if (phase.tag === "waiting") {
    const { code } = phase;
    const address = githubVerificationLabel(code.verificationUri);
    return (
      <View collapsable={false} className="gap-3">
        <Text className="px-4 text-sm leading-normal text-foreground-muted">
          <T>
            Open <Var>{address}</Var> and enter this code:
          </T>
        </Text>
        <View
          collapsable={false}
          className="flex-row items-center justify-between gap-3 rounded-[26px] border-continuous bg-grouped-card py-2 pl-5 pr-2"
        >
          <Text
            selectable
            accessibilityLabel={gt`GitHub code ${{ code: code.userCode }}`}
            className="min-w-0 shrink font-mono text-3xl font-t3-bold tracking-widest text-foreground"
          >
            {code.userCode}
          </Text>
          <IconButton
            accessibilityLabel={gt`Copy code`}
            icon="doc.on.doc"
            onPress={() => copyTextWithHaptic(code.userCode, { target: "GitHub code" })}
          />
        </View>
        <Button
          label={gt`Open ${{ address }}`}
          icon="arrow.up.right"
          tone="contrast"
          size="compact"
          onPress={() => void tryOpenExternalUrl(code.verificationUri, "provider-auth")}
        />
        <View collapsable={false} className="flex-row items-center gap-2 px-4">
          <AppActivityIndicator size="small" colorClassName="accent-foreground-muted" />
          <Text className="text-sm text-foreground-muted">
            <T>Waiting for GitHub…</T>
          </Text>
        </View>
      </View>
    );
  }

  if (phase.tag === "starting" || phase.tag === "redeeming") {
    return (
      <View collapsable={false} className="flex-row items-center gap-2 px-4">
        <AppActivityIndicator size="small" colorClassName="accent-foreground-muted" />
        <Text className="min-w-0 shrink text-sm text-foreground-muted">
          {phase.tag === "starting"
            ? gt`Asking GitHub for a sign-in code…`
            : gt`Signed in as @${{ login: phase.login }}. Starting your session…`}
        </Text>
      </View>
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
    <View collapsable={false} className="gap-3">
      {problem !== null ? (
        <Text
          accessibilityLiveRegion="polite"
          className={
            phase.tag === "error" || phase.tag === "not-allowed"
              ? "px-4 text-sm leading-normal text-danger-foreground"
              : "px-4 text-sm leading-normal text-warning-foreground"
          }
        >
          {problem}
        </Text>
      ) : null}
      <Button
        label={
          phase.tag === "idle"
            ? gt`Sign in with GitHub`
            : phase.tag === "expired"
              ? gt`Get a new code`
              : phase.tag === "not-allowed"
                ? gt`Try another account`
                : gt`Try again`
        }
        leading={
          <SourceControlIcon
            icon={sourceControlClients.get("github").icon}
            size={18}
            colorClassName="accent-screen"
          />
        }
        tone="contrast"
        size="compact"
        onPress={signIn}
      />
    </View>
  );
}
