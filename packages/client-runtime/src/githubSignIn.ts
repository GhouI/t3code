import type { AuthGitHubSignInPollResult, AuthGitHubSignInStartResult } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

/** What the person needs to finish signing in on GitHub. */
export interface GitHubSignInCode {
  readonly userCode: string;
  readonly verificationUri: string;
  readonly expiresAtMs: number;
}

export type GitHubSignInOutcome =
  | { readonly _tag: "SignedIn"; readonly login: string; readonly credential: string }
  | { readonly _tag: "NotAllowed"; readonly login: string }
  | { readonly _tag: "Expired" }
  | { readonly _tag: "Denied" }
  | { readonly _tag: "Cancelled" };

interface GitHubSignInInput {
  readonly start: () => Promise<AuthGitHubSignInStartResult>;
  readonly poll: (flowId: string) => Promise<AuthGitHubSignInPollResult>;
  readonly onCode: (code: GitHubSignInCode) => void;
}

class GitHubSignInRequestError extends Schema.TaggedError<GitHubSignInRequestError>()(
  "GitHubSignInRequestError",
  { cause: Schema.Defect() },
) {}

const isGitHubSignInRequestError = Schema.is(GitHubSignInRequestError);

const request = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new GitHubSignInRequestError({ cause }) });

const signIn = Effect.fn("clientRuntime.githubSignIn.run")(function* (input: GitHubSignInInput) {
  const started = yield* request(input.start);
  input.onCode({
    userCode: started.userCode,
    verificationUri: started.verificationUri,
    expiresAtMs: (yield* Clock.currentTimeMillis) + started.expiresIn * 1_000,
  });
  let intervalSeconds = started.interval;
  while (true) {
    yield* Effect.sleep(Duration.seconds(Math.max(1, intervalSeconds)));
    const result = yield* request(() => input.poll(started.flowId));
    switch (result.status) {
      case "pending":
      case "slow_down":
        intervalSeconds = result.interval;
        continue;
      case "expired":
        return { _tag: "Expired" } satisfies GitHubSignInOutcome;
      case "denied":
        return { _tag: "Denied" } satisfies GitHubSignInOutcome;
      case "not_allowed":
        return { _tag: "NotAllowed", login: result.login } satisfies GitHubSignInOutcome;
      case "signed_in":
        return {
          _tag: "SignedIn",
          login: result.login,
          credential: result.credential,
        } satisfies GitHubSignInOutcome;
    }
  }
});

/**
 * Runs GitHub's device flow through a T3 Code server: shows the code through `onCode`, then
 * polls at the server's pace until GitHub answers. A failed request rejects with its error so
 * the caller can offer a retry. A `SignedIn` credential is a one-time pairing code to redeem
 * right away.
 */
export async function runGitHubSignIn(
  input: GitHubSignInInput & { readonly signal: AbortSignal },
): Promise<GitHubSignInOutcome> {
  const exit = await Effect.runPromiseExit(signIn(input), { signal: input.signal });
  if (Exit.isSuccess(exit)) return exit.value;
  if (Cause.hasInterruptsOnly(exit.cause)) return { _tag: "Cancelled" };
  const error = Cause.squash(exit.cause);
  throw isGitHubSignInRequestError(error) ? error.cause : error;
}

/** `https://github.com/login/device` shown as `github.com/login/device`. */
export function githubVerificationLabel(verificationUri: string): string {
  if (!URL.canParse(verificationUri)) return verificationUri;
  const url = new URL(verificationUri);
  return `${url.host}${url.pathname.replace(/\/+$/, "")}`;
}
