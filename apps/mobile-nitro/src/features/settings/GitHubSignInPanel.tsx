import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  type GitHubSignInCode,
  githubVerificationLabel,
  runGitHubSignIn,
} from "@t3tools/client-runtime/github-sign-in";
import {
  type AtomCommandResult,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { msg } from "gt-i18n";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "nitro-ui-renderer";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { copyText, openUrl } from "../../platform/native.ts";
import { pollGitHubSignIn, startGitHubSignIn } from "../../state/environments.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { ActivityIndicator } from "../../ui/ActivityIndicator.tsx";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

type Phase =
  | { readonly tag: "idle" }
  | { readonly tag: "starting" }
  | { readonly tag: "waiting"; readonly code: GitHubSignInCode }
  | { readonly tag: "redeeming"; readonly login: string }
  | { readonly tag: "not-allowed"; readonly login: string }
  | { readonly tag: "expired" }
  | { readonly tag: "denied" }
  | { readonly tag: "error"; readonly message: string };

const quiet = { reportFailure: false } as const;

function valueOrThrow<A>(result: AtomCommandResult<A, unknown>): A {
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  return result.value;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return errorDisplayMessage(error, mNow) ?? error.message;
  return mNow(msg("GitHub sign-in failed."));
}

/**
 * apps/mobile's GitHubSignInPanel: signs in with GitHub through `host`. `redeem` pairs with the
 * one-time credential and resolves to an error message, or null once the environment is saved.
 */
export function GitHubSignInPanel(props: {
  readonly host: string;
  readonly redeem: (credential: string) => Promise<string | null>;
}) {
  const theme = useTheme();
  const m = useMessages();
  const [phase, setPhase] = useState<Phase>({ tag: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const signIn = () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ tag: "starting" });
    const { host } = props;
    void runGitHubSignIn({
      start: async () =>
        valueOrThrow(await runAtomCommand(appAtomRegistry, startGitHubSignIn, { host }, quiet)),
      poll: async (flowId) =>
        valueOrThrow(
          await runAtomCommand(appAtomRegistry, pollGitHubSignIn, { host, flowId }, quiet),
        ),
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
            const error = await props.redeem(outcome.credential);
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

  // Stops polling the host for GitHub's answer when the form goes away.
  useEffect(() => () => abortRef.current?.abort(), []);

  if (phase.tag === "waiting") {
    const { code } = phase;
    const address = githubVerificationLabel(code.verificationUri);
    return (
      <View layout={{ gap: 12 }}>
        <Text
          fontSize={14}
          lineHeight={20}
          color={theme.secondary}
          numberOfLines={0}
          layout={{ paddingLeft: 16, paddingRight: 16 }}
        >
          {m(msg`Open ${{ address }} and enter this code:`)}
        </Text>
        <View
          layout={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            minHeight: 64,
            paddingLeft: 20,
            paddingRight: 8,
          }}
          style={{ background: theme.groupedCard, cornerRadius: 26 }}
        >
          <Text fontSize={30} fontWeight="bold" color={theme.foreground} layout={{ flexShrink: 1 }}>
            {code.userCode}
          </Text>
          <Pressable
            onPress={() => copyText(code.userCode)}
            layout={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="doc.on.doc" size={22} color={theme.foreground} />
          </Pressable>
        </View>
        <Button
          label={m(msg`Open ${{ address }}`)}
          icon="arrow.up.right"
          tone="contrast"
          compact
          onPress={() => openUrl(code.verificationUri)}
        />
        <View
          layout={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingLeft: 16,
            paddingRight: 16,
          }}
        >
          <ActivityIndicator layout={{ width: 20, height: 20 }} />
          <Text fontSize={14} color={theme.secondary}>
            {m(msg("Waiting for GitHub…"))}
          </Text>
        </View>
      </View>
    );
  }

  if (phase.tag === "starting" || phase.tag === "redeeming") {
    return (
      <View
        layout={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <ActivityIndicator layout={{ width: 20, height: 20 }} />
        <Text fontSize={14} color={theme.secondary} numberOfLines={0} layout={{ flexShrink: 1 }}>
          {phase.tag === "starting"
            ? m(msg("Asking GitHub for a sign-in code…"))
            : m(msg`Signed in as @${{ login: phase.login }}. Starting your session…`)}
        </Text>
      </View>
    );
  }

  const problem =
    phase.tag === "not-allowed"
      ? m(
          msg`@${{ login: phase.login }} isn't allowed on this server. Sign in with an allowed GitHub account, or ask the server's owner to add yours.`,
        )
      : phase.tag === "expired"
        ? m(msg("The code expired before sign-in finished. Get a new code to try again."))
        : phase.tag === "denied"
          ? m(msg("Sign-in was cancelled on GitHub."))
          : phase.tag === "error"
            ? phase.message
            : null;

  return (
    <View layout={{ gap: 12 }}>
      {problem !== null ? (
        <Text
          fontSize={14}
          lineHeight={20}
          color={
            phase.tag === "error" || phase.tag === "not-allowed"
              ? theme.danger
              : theme.warningForeground
          }
          numberOfLines={0}
          layout={{ paddingLeft: 16, paddingRight: 16 }}
        >
          {problem}
        </Text>
      ) : null}
      <Button
        label={
          phase.tag === "idle"
            ? m(msg("Sign in with GitHub"))
            : phase.tag === "expired"
              ? m(msg("Get a new code"))
              : phase.tag === "not-allowed"
                ? m(msg("Try another account"))
                : m(msg("Try again"))
        }
        icon="sourcecontrol.github"
        tone="contrast"
        compact
        onPress={signIn}
      />
    </View>
  );
}
