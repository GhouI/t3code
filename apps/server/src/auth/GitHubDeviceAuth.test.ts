import * as NodePlatformCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, expect, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as TestClock from "effect/testing/TestClock";
import { HttpClient, HttpClientResponse } from "effect/http";

import * as ServerConfig from "../config.ts";
import { resolveGitHubSignInConfig } from "../cli/config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as EnvironmentAuth from "./EnvironmentAuth.ts";
import * as GitHubDeviceAuth from "./GitHubDeviceAuth.ts";
import * as ServerSecretStore from "./ServerSecretStore.ts";
import * as SessionStore from "./SessionStore.ts";

const GITHUB_SIGN_IN = { clientId: "Iv1.testclient", allowedUsers: ["ghoui"] };
const requestMetadata = { deviceType: "desktop" as const, os: "Linux", browser: "Chrome" };

/** A stand-in for github.com: each token poll answers with the next scripted reply. */
const makeGitHubMock = (input: {
  readonly tokenReplies: Array<unknown>;
  readonly login?: string;
  readonly deviceCode?: unknown;
}) => {
  const calls: Array<{ readonly path: string; readonly body: string }> = [];
  const client = HttpClient.make((request) =>
    Effect.sync(() => {
      const url = new URL(request.url);
      const body =
        request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
      calls.push({ path: `${url.host}${url.pathname}`, body });
      const reply =
        url.pathname === "/login/device/code"
          ? (input.deviceCode ?? {
              device_code: "device-code-1",
              user_code: "ABCD-1234",
              verification_uri: "https://github.test/login/device",
              expires_in: 900,
              interval: 5,
            })
          : url.pathname === "/login/oauth/access_token"
            ? (input.tokenReplies.shift() ?? { error: "authorization_pending" })
            : url.pathname === "/user"
              ? { login: input.login ?? "GhouI", id: 1 }
              : { message: "Not Found" };
      return HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(reply), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    }),
  );
  return { calls, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

const layerServerConfig = (overrides?: Partial<ServerConfig.ServerConfig["Service"]>) =>
  Layer.effect(
    ServerConfig.ServerConfig,
    Effect.gen(function* () {
      const config = yield* ServerConfig.ServerConfig;
      return { ...config, ...overrides } satisfies ServerConfig.ServerConfig["Service"];
    }),
  ).pipe(Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-github-auth-test-" })));

const layerAuth = (
  github: ReturnType<typeof makeGitHubMock>,
  overrides: Partial<ServerConfig.ServerConfig["Service"]> = { githubSignIn: GITHUB_SIGN_IN },
) => {
  const config = layerServerConfig(overrides);
  const environmentAuth = EnvironmentAuth.layer.pipe(
    Layer.provide(ManagedPolicy.layerTest()),
    Layer.provideMerge(SqlitePersistence.layerMemory),
    Layer.provide(ServerSecretStore.layer),
    Layer.provide(ServerEnvironment.layerIdentity),
    Layer.provide(config),
  );
  return Layer.effect(GitHubDeviceAuth.GitHubDeviceAuth, GitHubDeviceAuth.make).pipe(
    Layer.provide(
      Layer.succeed(GitHubDeviceAuth.GitHubEndpoints, {
        webBaseUrl: "https://github.test",
        apiBaseUrl: "https://api.github.test",
      }),
    ),
    Layer.provide(github.layer),
    Layer.provideMerge(environmentAuth),
    Layer.provideMerge(config),
  );
};

const bearerRequest = (token: string) =>
  ({ cookies: {}, headers: { authorization: `Bearer ${token}` } }) as unknown as Parameters<
    EnvironmentAuth.EnvironmentAuth["Service"]["authenticateHttpRequest"]
  >[0];

it.layer(Layer.mergeAll(NodeServices.layer, NodePlatformCrypto.layer))("GitHubDeviceAuth", (it) => {
  it.effect("signs in an allowed account and redeems the credential as a GitHub session", () => {
    const github = makeGitHubMock({
      tokenReplies: [{ error: "authorization_pending" }, { access_token: "gho_secret" }],
    });
    return Effect.gen(function* () {
      const deviceAuth = yield* GitHubDeviceAuth.GitHubDeviceAuth;
      const environmentAuth = yield* EnvironmentAuth.EnvironmentAuth;
      const started = yield* deviceAuth.start();
      expect(started).toMatchObject({
        userCode: "ABCD-1234",
        verificationUri: "https://github.test/login/device",
        expiresIn: 900,
        interval: 5,
      });
      expect(github.calls[0]).toEqual({
        path: "github.test/login/device/code",
        body: "client_id=Iv1.testclient",
      });

      // Too soon: answered without asking GitHub.
      expect(yield* deviceAuth.poll(started.flowId)).toEqual({ status: "pending", interval: 5 });
      expect(github.calls).toHaveLength(1);

      yield* TestClock.adjust("5 seconds");
      expect(yield* deviceAuth.poll(started.flowId)).toEqual({ status: "pending", interval: 5 });
      yield* TestClock.adjust("5 seconds");
      const signedIn = yield* deviceAuth.poll(started.flowId);
      assert(signedIn.status === "signed_in");
      expect(signedIn.login).toBe("GhouI");
      expect(github.calls.map((call) => call.path)).toEqual([
        "github.test/login/device/code",
        "github.test/login/oauth/access_token",
        "github.test/login/oauth/access_token",
        "api.github.test/user",
      ]);
      expect(github.calls[1]?.body).toContain("device_code=device-code-1");

      // The flow is spent; the credential is a one-time pairing code like any other.
      expect(yield* deviceAuth.poll(started.flowId)).toEqual({ status: "expired" });
      expect(yield* environmentAuth.listPairingLinks()).toEqual([]);
      const access = yield* environmentAuth.exchangeBootstrapCredentialForAccessToken(
        signedIn.credential,
        undefined,
        requestMetadata,
      );
      const session = yield* environmentAuth.authenticateHttpRequest(
        bearerRequest(access.access_token),
      );
      expect(session.subject).toBe("github:ghoui");
      expect(
        (yield* environmentAuth.getSessionState(bearerRequest(access.access_token))).githubLogin,
      ).toBe("ghoui");
      const [listed] = yield* environmentAuth.listClientSessions(session.sessionId);
      expect(listed?.client.label).toBe("GitHub @GhouI");
      const reused = yield* environmentAuth
        .exchangeBootstrapCredentialForAccessToken(signedIn.credential, undefined, requestMetadata)
        .pipe(Effect.flip);
      expect(reused._tag).toBe("ServerAuthInvalidCredentialError");
    }).pipe(Effect.provide(layerAuth(github)));
  });

  it.effect("refuses an account that is not on the allowlist", () => {
    const github = makeGitHubMock({
      tokenReplies: [{ access_token: "gho_other" }],
      login: "someone-else",
    });
    return Effect.gen(function* () {
      const deviceAuth = yield* GitHubDeviceAuth.GitHubDeviceAuth;
      const environmentAuth = yield* EnvironmentAuth.EnvironmentAuth;
      const started = yield* deviceAuth.start();
      yield* TestClock.adjust("5 seconds");
      expect(yield* deviceAuth.poll(started.flowId)).toEqual({
        status: "not_allowed",
        login: "someone-else",
      });
      expect(yield* deviceAuth.poll(started.flowId)).toEqual({ status: "expired" });
      expect(yield* environmentAuth.listSessions()).toEqual([]);
    }).pipe(Effect.provide(layerAuth(github)));
  });

  it.effect("reports expired and denied codes and backs off when GitHub says slow_down", () => {
    const github = makeGitHubMock({
      tokenReplies: [
        { error: "slow_down", interval: 10 },
        { error: "expired_token" },
        { error: "access_denied" },
      ],
    });
    return Effect.gen(function* () {
      const deviceAuth = yield* GitHubDeviceAuth.GitHubDeviceAuth;
      const first = yield* deviceAuth.start();
      yield* TestClock.adjust("5 seconds");
      expect(yield* deviceAuth.poll(first.flowId)).toEqual({ status: "slow_down", interval: 10 });
      yield* TestClock.adjust("5 seconds");
      expect(yield* deviceAuth.poll(first.flowId)).toEqual({ status: "pending", interval: 10 });
      expect(github.calls).toHaveLength(2);
      yield* TestClock.adjust("5 seconds");
      expect(yield* deviceAuth.poll(first.flowId)).toEqual({ status: "expired" });

      const second = yield* deviceAuth.start();
      yield* TestClock.adjust("5 seconds");
      expect(yield* deviceAuth.poll(second.flowId)).toEqual({ status: "denied" });

      // A flow past its lifetime ends without asking GitHub.
      const third = yield* deviceAuth.start();
      const callsBefore = github.calls.length;
      yield* TestClock.adjust("16 minutes");
      expect(yield* deviceAuth.poll(third.flowId)).toEqual({ status: "expired" });
      expect(github.calls).toHaveLength(callsBefore);
      expect(yield* deviceAuth.poll("not-a-flow")).toEqual({ status: "expired" });
    }).pipe(Effect.provide(layerAuth(github)));
  });

  it.effect("explains a GitHub app without device flow and refuses when sign-in is off", () =>
    Effect.gen(function* () {
      const misconfigured = makeGitHubMock({
        tokenReplies: [],
        deviceCode: { error: "device_flow_disabled" },
      });
      const failed = yield* GitHubDeviceAuth.GitHubDeviceAuth.pipe(
        Effect.flatMap((deviceAuth) => deviceAuth.start()),
        Effect.flip,
        Effect.provide(layerAuth(misconfigured)),
      );
      assert(failed._tag === "GitHubSignInFailedError");
      expect(failed.detail).toContain("Enable Device Flow");

      const off = makeGitHubMock({ tokenReplies: [] });
      const unavailable = yield* GitHubDeviceAuth.GitHubDeviceAuth.pipe(
        Effect.flatMap((deviceAuth) => deviceAuth.start()),
        Effect.flip,
        Effect.provide(layerAuth(off, {})),
      );
      expect(unavailable._tag).toBe("GitHubSignInUnavailableError");
      expect(off.calls).toEqual([]);
    }),
  );

  it.effect("admits only GitHub and host-local sessions while sign-in is required", () => {
    const github = makeGitHubMock({ tokenReplies: [] });
    return Effect.gen(function* () {
      const environmentAuth = yield* EnvironmentAuth.EnvironmentAuth;
      const sessions = yield* SessionStore.SessionStore;
      const descriptor = yield* environmentAuth.getDescriptor();
      expect(descriptor.githubSignInRequired).toBe(true);

      const issue = (subject: string) =>
        sessions.issue({
          method: "bearer-access-token",
          subject,
          scopes: ["orchestration:read"],
          client: { deviceType: "desktop" },
        });
      const refused = (token: string) =>
        environmentAuth.authenticateHttpRequest(bearerRequest(token)).pipe(Effect.flip);

      // A session paired before GitHub sign-in was turned on.
      const paired = yield* refused((yield* issue("one-time-token")).token);
      assert(paired._tag === "ServerAuthInvalidCredentialError");
      expect(paired.credentialFailureReason).toBe("github_sign_in_required");
      expect((yield* refused((yield* issue("cloud-connect")).token))._tag).toBe(
        "ServerAuthInvalidCredentialError",
      );
      // An account taken off the allowlist.
      expect((yield* refused((yield* issue("github:octocat")).token))._tag).toBe(
        "ServerAuthInvalidCredentialError",
      );

      const allowed = yield* issue("github:ghoui");
      expect(
        (yield* environmentAuth.authenticateHttpRequest(bearerRequest(allowed.token))).subject,
      ).toBe("github:ghoui");
      const cli = yield* environmentAuth.issueSession({ label: "t3 auth session issue" });
      expect(
        (yield* environmentAuth.authenticateHttpRequest(bearerRequest(cli.token))).subject,
      ).toBe("cli-issued-session");

      // A key-bound session from before cannot renew its way back in.
      const renewable = yield* sessions.issue({
        method: "dpop-access-token",
        subject: "one-time-token",
        scopes: ["orchestration:read"],
        client: { deviceType: "mobile" },
        proofKeyThumbprint: "thumbprint",
        renewalWindow: Duration.days(30),
      });
      const renewal = yield* environmentAuth
        .renewAccessToken(renewable.token, "thumbprint", Effect.void)
        .pipe(Effect.flip);
      assert(renewal._tag === "ServerAuthInvalidCredentialError");
      expect(renewal.credentialFailureReason).toBe("github_sign_in_required");

      // A pairing link alone no longer starts a session.
      const link = yield* environmentAuth.createPairingLink();
      const exchange = yield* environmentAuth
        .exchangeBootstrapCredentialForAccessToken(link.credential, undefined, requestMetadata)
        .pipe(Effect.flip);
      assert(exchange._tag === "ServerAuthInvalidCredentialError");
      expect(exchange.credentialFailureReason).toBe("github_sign_in_required");
      const browser = yield* environmentAuth
        .createBrowserSession((yield* environmentAuth.createPairingLink()).credential, {
          deviceType: "desktop",
        })
        .pipe(Effect.flip);
      assert(browser._tag === "ServerAuthInvalidCredentialError");
      expect(browser.credentialFailureReason).toBe("github_sign_in_required");
    }).pipe(Effect.provide(layerAuth(github)));
  });
});

describe("resolveGitHubSignInConfig", () => {
  const resolve = (clientId: string | undefined, allowedUsers: string | undefined) =>
    resolveGitHubSignInConfig({ clientId, allowedUsers }).pipe(Effect.result);

  it.effect("turns GitHub sign-in on only with both settings", () =>
    Effect.gen(function* () {
      expect(yield* resolve(undefined, undefined)).toEqual(Result.succeed(undefined));
      expect(yield* resolve("  ", "")).toEqual(Result.succeed(undefined));
      expect(yield* resolve("Iv1.abc", " GhouI, @Octocat ,ghoui,")).toEqual(
        Result.succeed({ clientId: "Iv1.abc", allowedUsers: ["ghoui", "octocat"] }),
      );

      const missingUsers = yield* resolve("Iv1.abc", undefined);
      assert(Result.isFailure(missingUsers));
      expect(missingUsers.failure.message).toContain("--github-allowed-users");
      const missingClient = yield* resolve(undefined, "ghoui");
      assert(Result.isFailure(missingClient));
      expect(missingClient.failure.message).toContain("--github-client-id");
      const invalidUser = yield* resolve("Iv1.abc", "ghoui,not a user,-bad");
      assert(Result.isFailure(invalidUser));
      expect(invalidUser.failure.message).toContain("not a user, -bad");
    }),
  );
});
