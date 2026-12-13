import type { AuthGitHubSignInPollResult } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { GitHubSignInPanel } from "./GitHubSignInPanel";

const started = {
  flowId: "flow-1",
  userCode: "WDJB-MJHT",
  verificationUri: "https://github.com/login/device",
  expiresIn: 900,
  interval: 1,
};

const renderPanel = (pollResults: ReadonlyArray<AuthGitHubSignInPollResult>) => {
  const results = [...pollResults];
  const poll = vi.fn(() => Promise.resolve(results.shift() ?? { status: "expired" as const }));
  const redeem = vi.fn(() => Promise.resolve());
  return {
    poll,
    redeem,
    screen: render(
      <GitHubSignInPanel start={() => Promise.resolve(started)} poll={poll} redeem={redeem} />,
    ),
  };
};

it("shows the code and redeems the credential once GitHub signs the account in", async () => {
  const { redeem, screen: rendering } = renderPanel([
    {
      status: "signed_in",
      login: "GhouI",
      credential: "ONE-TIME-CODE",
      expiresAt: DateTime.makeUnsafe("2026-12-13T00:00:00Z"),
    },
  ]);
  await using screen = await rendering;

  await screen.getByRole("button", { name: "Sign in with GitHub" }).click();
  await expect.element(screen.getByText("WDJB-MJHT")).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Open github.com/login/device" }))
    .toHaveAttribute("href", "https://github.com/login/device");

  await vi.waitFor(() => expect(redeem).toHaveBeenCalledWith("ONE-TIME-CODE", "GhouI"), {
    timeout: 5_000,
  });
  await expect
    .element(screen.getByText("Signed in as @GhouI. Starting your session…"))
    .toBeVisible();
});

it("explains an account that is not allowed and an expired code", async () => {
  const { redeem, screen: rendering } = renderPanel([
    { status: "pending", interval: 1 },
    { status: "not_allowed", login: "octocat" },
    { status: "expired" },
  ]);
  await using screen = await rendering;

  await screen.getByRole("button", { name: "Sign in with GitHub" }).click();
  await expect
    .element(screen.getByText(/@octocat isn't allowed on this server/), { timeout: 5_000 })
    .toBeVisible();

  await screen.getByRole("button", { name: "Try another account" }).click();
  await expect
    .element(screen.getByText(/The code expired before sign-in finished/), { timeout: 5_000 })
    .toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Get a new code" })).toBeVisible();
  expect(redeem).not.toHaveBeenCalled();
});
