import type { AuthGitHubSignInPollResult, AuthGitHubSignInStartResult } from "@t3tools/contracts";
import {
  runAtomCommand,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";

import {
  pollGitHubSignIn as pollGitHubSignInCommand,
  requiresGitHubSignIn as requiresGitHubSignInCommand,
  startGitHubSignIn as startGitHubSignInCommand,
} from "../../connection/onboarding";
import { appAtomRegistry } from "../../state/atom-registry";

// GitHub sign-in against a host this device is not paired with yet.

const quiet = { reportFailure: false } as const;

function valueOrThrow<A>(result: AtomCommandResult<A, unknown>): A {
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  return result.value;
}

/** Whether `host` refuses pairing codes alone. False when it cannot be asked. */
export async function requiresGitHubSignIn(host: string): Promise<boolean> {
  const result = await runAtomCommand(
    appAtomRegistry,
    requiresGitHubSignInCommand,
    { host },
    quiet,
  );
  return result._tag === "Success" && result.value;
}

export async function startGitHubSignIn(host: string): Promise<AuthGitHubSignInStartResult> {
  return valueOrThrow(
    await runAtomCommand(appAtomRegistry, startGitHubSignInCommand, { host }, quiet),
  );
}

export async function pollGitHubSignIn(
  host: string,
  flowId: string,
): Promise<AuthGitHubSignInPollResult> {
  return valueOrThrow(
    await runAtomCommand(appAtomRegistry, pollGitHubSignInCommand, { host, flowId }, quiet),
  );
}
