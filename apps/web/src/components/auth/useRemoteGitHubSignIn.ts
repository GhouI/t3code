import type { AuthGitHubSignInPollResult, AuthGitHubSignInStartResult } from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";

import { pollGitHubSignIn, startGitHubSignIn } from "~/connection/onboarding";
import { useAtomCommand } from "~/state/use-atom-command";

/** GitHub sign-in against a host this client is not connected to yet. */
export function useRemoteGitHubSignIn(host: string): {
  readonly start: () => Promise<AuthGitHubSignInStartResult>;
  readonly poll: (flowId: string) => Promise<AuthGitHubSignInPollResult>;
} {
  const startCommand = useAtomCommand(startGitHubSignIn, { reportFailure: false });
  const pollCommand = useAtomCommand(pollGitHubSignIn, { reportFailure: false });
  return {
    start: () =>
      startCommand({ host }).then((result) => {
        if (result._tag === "Failure") throw squashAtomCommandFailure(result);
        return result.value;
      }),
    poll: (flowId) =>
      pollCommand({ host, flowId }).then((result) => {
        if (result._tag === "Failure") throw squashAtomCommandFailure(result);
        return result.value;
      }),
  };
}
