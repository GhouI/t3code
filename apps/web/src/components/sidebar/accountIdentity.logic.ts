import type { SourceControlDiscoveryResult } from "@t3tools/contracts";
import * as Option from "effect/Option";

export type AccountIdentity =
  | { readonly source: "sign-in"; readonly login: string }
  | { readonly source: "source-control"; readonly login: string };

const GITHUB_HOST = "github.com";

/**
 * The github.com account the environment uses for source control. Enterprise hosts are skipped:
 * their logins name other people on github.com.
 */
export function sourceControlGitHubLogin(
  discovery: SourceControlDiscoveryResult | null,
): string | null {
  const auth = discovery?.sourceControlProviders.find(
    (provider) => provider.kind === "github",
  )?.auth;
  if (auth === undefined) return null;
  if (auth.status === "authenticated" && Option.getOrNull(auth.host) === GITHUB_HOST) {
    return Option.getOrNull(auth.account);
  }
  const signedIn = (auth.accounts ?? []).filter(
    (entry) => entry.host === GITHUB_HOST && entry.authenticated,
  );
  return (signedIn.find((entry) => entry.active) ?? signedIn[0])?.account ?? null;
}

/** GitHub sign-in names who is using this client; the source control account is the host's. */
export function resolveAccountIdentity(
  signInLogin: string | null,
  sourceControlLogin: string | null,
): AccountIdentity | null {
  if (signInLogin !== null) return { source: "sign-in", login: signInLogin };
  if (sourceControlLogin !== null) return { source: "source-control", login: sourceControlLogin };
  return null;
}
