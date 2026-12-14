import {
  type SourceControlDiscoveryResult,
  type SourceControlProviderAuth,
  SourceControlProviderKind,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { describe, expect, it } from "vite-plus/test";

import { resolveAccountIdentity, sourceControlGitHubLogin } from "./accountIdentity.logic";

const discovery = (auth: Partial<SourceControlProviderAuth>): SourceControlDiscoveryResult => ({
  versionControlSystems: [],
  sourceControlProviders: [
    {
      kind: SourceControlProviderKind.make("github"),
      label: "GitHub",
      status: "available",
      version: Option.none(),
      installHint: "Install gh",
      detail: Option.none(),
      auth: {
        status: "authenticated",
        account: Option.none(),
        host: Option.none(),
        detail: Option.none(),
        ...auth,
      },
    },
  ],
});

describe("resolveAccountIdentity", () => {
  it("prefers GitHub sign-in, then the source control account, then nothing", () => {
    expect(resolveAccountIdentity("signer", "octocat")).toEqual({
      source: "sign-in",
      login: "signer",
    });
    expect(resolveAccountIdentity(null, "octocat")).toEqual({
      source: "source-control",
      login: "octocat",
    });
    expect(resolveAccountIdentity(null, null)).toBeNull();
  });
});

describe("sourceControlGitHubLogin", () => {
  it("uses only a github.com account", () => {
    expect(
      sourceControlGitHubLogin(
        discovery({ account: Option.some("octocat"), host: Option.some("github.com") }),
      ),
    ).toBe("octocat");
    expect(
      sourceControlGitHubLogin(
        discovery({
          account: Option.some("work-login"),
          host: Option.some("ghe.example.com"),
          accounts: [
            { host: "ghe.example.com", account: "work-login", active: true, authenticated: true },
            { host: "github.com", account: "stale", active: false, authenticated: false },
            { host: "github.com", account: "octocat", active: false, authenticated: true },
          ],
        }),
      ),
    ).toBe("octocat");
    expect(
      sourceControlGitHubLogin(
        discovery({ status: "unauthenticated", host: Option.some("github.com") }),
      ),
    ).toBeNull();
    expect(sourceControlGitHubLogin(null)).toBeNull();
  });
});
