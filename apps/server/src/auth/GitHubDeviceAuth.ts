import {
  AuthStandardClientScopes,
  type AuthGitHubSignInPollResult,
  type AuthGitHubSignInStartResult,
  githubAuthSubject,
  isGitHubLogin,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest } from "effect/http";

import * as ServerConfig from "../config.ts";
import * as EnvironmentAuth from "./EnvironmentAuth.ts";

/**
 * Where GitHub's device flow and REST API live. Overridable only so tests and local mocks never
 * reach github.com; production servers always use the defaults.
 */
export class GitHubEndpoints extends Context.Service<
  GitHubEndpoints,
  { readonly webBaseUrl: string; readonly apiBaseUrl: string }
>()("t3/auth/GitHubDeviceAuth/GitHubEndpoints") {}

const layerGitHubEndpoints = Layer.effect(
  GitHubEndpoints,
  Config.all({
    webBaseUrl: Config.String("T3CODE_GITHUB_WEB_URL").pipe(
      Config.withDefault("https://github.com"),
    ),
    apiBaseUrl: Config.String("T3CODE_GITHUB_API_URL").pipe(
      Config.withDefault("https://api.github.com"),
    ),
  }).pipe(
    Effect.map(({ webBaseUrl, apiBaseUrl }) =>
      GitHubEndpoints.of({
        webBaseUrl: webBaseUrl.replace(/\/+$/, ""),
        apiBaseUrl: apiBaseUrl.replace(/\/+$/, ""),
      }),
    ),
    Effect.orDie,
  ),
);

export class GitHubSignInUnavailableError extends Schema.TaggedError<GitHubSignInUnavailableError>()(
  "GitHubSignInUnavailableError",
  {},
) {
  override get message(): string {
    return "This server does not use GitHub sign-in.";
  }
}

export class GitHubSignInBusyError extends Schema.TaggedError<GitHubSignInBusyError>()(
  "GitHubSignInBusyError",
  {},
) {
  override get message(): string {
    return "Too many GitHub sign-ins are waiting. Try again in a few minutes.";
  }
}

export class GitHubSignInFailedError extends Schema.TaggedError<GitHubSignInFailedError>()(
  "GitHubSignInFailedError",
  {
    /** Safe to show the person signing in. */
    detail: Schema.String,
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {
  override get message(): string {
    return this.detail;
  }
}

export class GitHubDeviceAuth extends Context.Service<
  GitHubDeviceAuth,
  {
    readonly start: () => Effect.Effect<
      AuthGitHubSignInStartResult,
      GitHubSignInUnavailableError | GitHubSignInBusyError | GitHubSignInFailedError
    >;
    readonly poll: (
      flowId: string,
    ) => Effect.Effect<
      AuthGitHubSignInPollResult,
      GitHubSignInUnavailableError | GitHubSignInFailedError
    >;
  }
>()("t3/auth/GitHubDeviceAuth") {}

const DeviceCodeResponse = Schema.Struct({
  device_code: Schema.String.check(Schema.isNonEmpty()),
  user_code: Schema.String.check(Schema.isNonEmpty()),
  verification_uri: Schema.String.check(Schema.isNonEmpty()),
  expires_in: Schema.Number,
  interval: Schema.optionalKey(Schema.Number),
});
const AccessTokenResponse = Schema.Union([
  Schema.Struct({ access_token: Schema.String.check(Schema.isNonEmpty()) }),
  Schema.Struct({
    error: Schema.String,
    error_description: Schema.optionalKey(Schema.String),
    interval: Schema.optionalKey(Schema.Number),
  }),
]);
const GitHubUser = Schema.Struct({ login: Schema.String });
const GitHubErrorBody = Schema.Struct({
  error: Schema.optionalKey(Schema.String),
  error_description: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
});
const decodeDeviceCode = Schema.decodeUnknownOption(DeviceCodeResponse);
const decodeAccessToken = Schema.decodeUnknownOption(AccessTokenResponse);
const decodeUser = Schema.decodeUnknownOption(GitHubUser);
const decodeErrorBody = Schema.decodeUnknownOption(GitHubErrorBody);

interface PendingFlow {
  readonly deviceCode: string;
  readonly expiresAtMs: number;
  readonly intervalSeconds: number;
  readonly nextPollAtMs: number;
  readonly polling: boolean;
}

// Each pending flow holds a GitHub device code; this bounds what unauthenticated callers can
// make the server remember and ask GitHub for.
const MAX_PENDING_FLOWS = 20;
const DEFAULT_INTERVAL_SECONDS = 5;
const MAX_FLOW_LIFETIME_SECONDS = 15 * 60;
const GITHUB_REQUEST_TIMEOUT = Duration.seconds(15);
// Just long enough for the client to redeem it at once.
const SIGNED_IN_CREDENTIAL_TTL = Duration.minutes(2);

const describeGitHubError = (error: string, description: string | undefined) => {
  switch (error) {
    case "device_flow_disabled":
      return "Device flow is turned off for this GitHub OAuth App. Tick Enable Device Flow in the app's settings on GitHub.";
    case "incorrect_client_credentials":
    case "Not Found":
      return "GitHub does not recognize this server's GitHub client ID.";
    default:
      return `GitHub refused the sign-in: ${description ?? error}`;
  }
};

/** @public */
export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const endpoints = yield* GitHubEndpoints;
  const http = yield* HttpClient.HttpClient;
  const random = yield* SecureRandom.SecureRandom;
  const environmentAuth = yield* EnvironmentAuth.EnvironmentAuth;
  const githubSignIn = config.githubSignIn;
  const flows = yield* Ref.make(new Map<string, PendingFlow>());
  if (githubSignIn !== undefined) {
    yield* Effect.logInfo("GitHub sign-in is required for every client.", {
      allowedUsers: githubSignIn.allowedUsers,
    });
  }

  const requireConfig = githubSignIn
    ? Effect.succeed(githubSignIn)
    : Effect.fail(new GitHubSignInUnavailableError({}));

  const githubUnreachable = (cause: unknown) =>
    new GitHubSignInFailedError({ detail: "Could not reach GitHub. Try again.", cause });

  const postForm = (url: string, form: Record<string, string>) =>
    HttpClientRequest.post(url).pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.setHeader("user-agent", "t3code-server"),
      HttpClientRequest.bodyUrlParams(form),
      http.execute,
      Effect.flatMap((response) => response.json),
      Effect.timeout(GITHUB_REQUEST_TIMEOUT),
      Effect.mapError(githubUnreachable),
    );

  const pruneExpired = (nowMs: number) =>
    Ref.update(flows, (current) => {
      const next = new Map(current);
      for (const [id, flow] of current) {
        if (flow.expiresAtMs <= nowMs) next.delete(id);
      }
      return next;
    });

  const start: GitHubDeviceAuth["Service"]["start"] = Effect.fn("GitHubDeviceAuth.start")(
    function* () {
      const { clientId } = yield* requireConfig;
      const nowMs = yield* Clock.currentTimeMillis;
      yield* pruneExpired(nowMs);
      if ((yield* Ref.get(flows)).size >= MAX_PENDING_FLOWS) {
        return yield* new GitHubSignInBusyError({});
      }
      // No scope: the public profile, which names the login, needs none.
      const body = yield* postForm(`${endpoints.webBaseUrl}/login/device/code`, {
        client_id: clientId,
      });
      const deviceCode = decodeDeviceCode(body);
      if (Option.isNone(deviceCode)) {
        const error = Option.getOrUndefined(decodeErrorBody(body));
        return yield* new GitHubSignInFailedError({
          detail: describeGitHubError(
            error?.error ?? error?.message ?? "unexpected_response",
            error?.error_description,
          ),
        });
      }
      const verificationUri = URL.canParse(deviceCode.value.verification_uri)
        ? new URL(deviceCode.value.verification_uri)
        : undefined;
      if (verificationUri?.protocol !== "https:" && verificationUri?.protocol !== "http:") {
        return yield* new GitHubSignInFailedError({
          detail: "GitHub returned an unexpected sign-in address.",
        });
      }
      const intervalSeconds = Math.max(
        1,
        Math.ceil(deviceCode.value.interval ?? DEFAULT_INTERVAL_SECONDS),
      );
      const expiresIn = Math.max(
        1,
        Math.min(MAX_FLOW_LIFETIME_SECONDS, Math.floor(deviceCode.value.expires_in)),
      );
      const flowId = Buffer.from(
        yield* random.randomBytes(32).pipe(Effect.mapError(githubUnreachable)),
      ).toString("base64url");
      const flowStartedAtMs = yield* Clock.currentTimeMillis;
      yield* Ref.update(flows, (current) =>
        new Map(current).set(flowId, {
          deviceCode: deviceCode.value.device_code,
          expiresAtMs: flowStartedAtMs + expiresIn * 1_000,
          intervalSeconds,
          nextPollAtMs: flowStartedAtMs + intervalSeconds * 1_000,
          polling: false,
        }),
      );
      return {
        flowId,
        userCode: deviceCode.value.user_code,
        verificationUri: verificationUri.toString(),
        expiresIn,
        interval: intervalSeconds,
      } satisfies AuthGitHubSignInStartResult;
    },
  );

  const endFlow = (flowId: string) =>
    Ref.update(flows, (current) => {
      const next = new Map(current);
      next.delete(flowId);
      return next;
    });

  const fetchLogin = Effect.fn("GitHubDeviceAuth.fetchLogin")(function* (accessToken: string) {
    const user = yield* HttpClientRequest.get(`${endpoints.apiBaseUrl}/user`).pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.bearerToken(accessToken),
      HttpClientRequest.setHeader("user-agent", "t3code-server"),
      HttpClientRequest.setHeader("x-github-api-version", "2022-11-28"),
      http.execute,
      Effect.flatMap((response) => (response.status === 200 ? response.json : Effect.undefined)),
      Effect.timeout(GITHUB_REQUEST_TIMEOUT),
      Effect.mapError(githubUnreachable),
    );
    const login = Option.getOrUndefined(decodeUser(user))?.login;
    if (login === undefined || !isGitHubLogin(login)) {
      return yield* new GitHubSignInFailedError({
        detail: "GitHub did not say which account signed in.",
      });
    }
    return login;
  });

  const exchange = Effect.fn("GitHubDeviceAuth.exchange")(function* (
    clientId: string,
    allowedUsers: ReadonlyArray<string>,
    flowId: string,
    flow: PendingFlow,
  ) {
    const body = yield* postForm(`${endpoints.webBaseUrl}/login/oauth/access_token`, {
      client_id: clientId,
      device_code: flow.deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    const response = Option.getOrUndefined(decodeAccessToken(body));
    const nowMs = yield* Clock.currentTimeMillis;
    if (response === undefined) {
      return yield* new GitHubSignInFailedError({
        detail: "GitHub answered the sign-in with something unexpected.",
      });
    }
    if ("error" in response) {
      switch (response.error) {
        case "authorization_pending":
          yield* Ref.update(flows, (current) =>
            new Map(current).set(flowId, {
              ...flow,
              nextPollAtMs: nowMs + flow.intervalSeconds * 1_000,
            }),
          );
          return { status: "pending", interval: flow.intervalSeconds } as const;
        case "slow_down": {
          const intervalSeconds = Math.max(
            flow.intervalSeconds + DEFAULT_INTERVAL_SECONDS,
            Math.ceil(response.interval ?? 0),
          );
          yield* Ref.update(flows, (current) =>
            new Map(current).set(flowId, {
              ...flow,
              intervalSeconds,
              nextPollAtMs: nowMs + intervalSeconds * 1_000,
            }),
          );
          return { status: "slow_down", interval: intervalSeconds } as const;
        }
        case "expired_token":
          yield* endFlow(flowId);
          return { status: "expired" } as const;
        case "access_denied":
          yield* endFlow(flowId);
          return { status: "denied" } as const;
        default:
          yield* endFlow(flowId);
          return yield* new GitHubSignInFailedError({
            detail: describeGitHubError(response.error, response.error_description),
          });
      }
    }
    yield* endFlow(flowId);
    // The GitHub token only names the account; it is never stored.
    const login = yield* fetchLogin(response.access_token);
    if (!allowedUsers.includes(login.toLowerCase())) {
      yield* Effect.logWarning("Refused GitHub sign-in from an account not on the allowlist.", {
        login,
      });
      return { status: "not_allowed", login } as const;
    }
    const issued = yield* environmentAuth
      .createPairingLink({
        scopes: AuthStandardClientScopes,
        subject: githubAuthSubject(login),
        label: `GitHub @${login}`,
        ttl: SIGNED_IN_CREDENTIAL_TTL,
      })
      .pipe(
        Effect.mapError(
          (cause) =>
            new GitHubSignInFailedError({
              detail: "Signed in with GitHub, but the server could not start a session.",
              cause,
            }),
        ),
      );
    yield* Effect.logInfo("GitHub sign-in succeeded.", { login });
    return {
      status: "signed_in",
      login,
      credential: issued.credential,
      expiresAt: DateTime.toUtc(issued.expiresAt),
    } as const;
  });

  const poll: GitHubDeviceAuth["Service"]["poll"] = Effect.fn("GitHubDeviceAuth.poll")(
    function* (flowId) {
      const { clientId, allowedUsers } = yield* requireConfig;
      const nowMs = yield* Clock.currentTimeMillis;
      yield* pruneExpired(nowMs);
      // Claim the flow so two polls at once ask GitHub only once.
      const claimed = yield* Ref.modify(
        flows,
        (current): readonly [PendingFlow | "expired" | "wait", Map<string, PendingFlow>] => {
          const flow = current.get(flowId);
          if (flow === undefined) return ["expired", current];
          if (flow.polling || nowMs < flow.nextPollAtMs) return ["wait", current];
          return [flow, new Map(current).set(flowId, { ...flow, polling: true })];
        },
      );
      if (claimed === "expired") return { status: "expired" } as const;
      if (claimed === "wait") {
        const flow = (yield* Ref.get(flows)).get(flowId);
        return { status: "pending", interval: flow?.intervalSeconds ?? DEFAULT_INTERVAL_SECONDS };
      }
      return yield* exchange(clientId, allowedUsers, flowId, claimed).pipe(
        // A failed request leaves the flow to be polled again.
        Effect.onError(() =>
          Ref.update(flows, (current) => {
            const flow = current.get(flowId);
            return flow === undefined
              ? current
              : new Map(current).set(flowId, { ...flow, polling: false });
          }),
        ),
      );
    },
  );

  return GitHubDeviceAuth.of({ start, poll });
});

export const layer = Layer.effect(GitHubDeviceAuth, make).pipe(Layer.provide(layerGitHubEndpoints));
