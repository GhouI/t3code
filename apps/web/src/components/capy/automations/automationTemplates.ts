import type { ScheduledTaskWebhookFilter } from "@t3tools/contracts";
import { msg } from "gt-react";
import {
  BugIcon,
  CalendarClockIcon,
  FlaskConicalIcon,
  HashIcon,
  KanbanIcon,
  MessagesSquareIcon,
  NewspaperIcon,
  PackageIcon,
  WebhookIcon,
  type LucideIcon,
} from "lucide-react";

import { PullRequestGlyph } from "../../pullRequest/pullRequestIcons";
import type { DraftState } from "../../settings/scheduledTasksSettings.logic";

export type AutomationTrigger = "schedule" | "webhook" | "slack" | "linear" | "sentry";

export interface AutomationTemplate {
  readonly id: string;
  readonly icon: LucideIcon;
  /** `msg()` strings, resolved with `useMessages()`. */
  readonly title: string;
  readonly description: string;
  readonly prompt: string;
  /** A model-facing prompt with webhook placeholders, used as written instead of `prompt`. */
  readonly promptTemplate?: string;
  readonly trigger: AutomationTrigger;
  /** Prefills T3's scheduled-task editor. Absent when T3 has no local trigger for it yet. */
  readonly draft?: Partial<DraftState>;
  /** Webhook filters the editor starts with. */
  readonly filters?: ReadonlyArray<ScheduledTaskWebhookFilter>;
  /** Steps to connect the outside service, shown before and after the automation is created. */
  readonly setup?: AutomationSetup;
}

interface AutomationSetup {
  /** `msg()` strings, in order. */
  readonly steps: ReadonlyArray<string>;
  /** Where in Settings the service is connected, when T3 talks to it itself. */
  readonly settingsLink?: { readonly label: string; readonly to: "/settings/source-control" };
}

const EVERY_DAY = new Set([0, 1, 2, 3, 4, 5, 6]);
const WEEKDAYS = new Set([1, 2, 3, 4, 5]);

const SLACK_STEPS = [
  msg("Create the automation, then copy its webhook URL from this panel."),
  msg(
    "In Slack, open Apps, add the Outgoing WebHooks app, and choose Add Outgoing WebHooks integration.",
  ),
  msg(
    "Pick the channel to watch, such as your bugs or support channel, and optionally trigger words.",
  ),
  msg(
    "Paste the URL into URL(s) and save. Slack posts each matching message with its text, user_name and channel_name, which the prompt reads.",
  ),
  msg(
    "Optional: copy the Token Slack shows, edit this automation, and add a filter body.token equals that token, so only Slack can start it.",
  ),
  msg(
    "Any Slack bot or workflow step that posts JSON with text, user_name and channel_name works the same way.",
  ),
];

// Model-facing prompts with webhook placeholders: sent as written, so not translated.
const SLACK_BUG_PROMPT = `{{body.user_name}} posted in Slack #{{body.channel_name}}:

{{body.text}}

Decide whether this is a customer bug report. If it is not, say so in one line and stop.
If it is: find the affected code in this repository, estimate the impact (who is affected, how often, and since when, using recent commits), reproduce it with a test, and prepare a minimal fix in this worktree. Open a pull request only when the test passes with the fix.
End with a short reply to paste into the Slack thread: what is broken, who is affected, and the fix and how it was verified.`;

const SLACK_SUPPORT_PROMPT = `{{body.user_name}} asked in Slack #{{body.channel_name}}:

{{body.text}}

Classify it as a technical question about this codebase, a bug report, a feature request, or not actionable.
For a technical question, answer it from this repository, citing the files you relied on, and say how sure you are. Do not change any code.
End with a reply to paste into Slack, under 150 words.`;

const SENTRY_PROMPT = `Sentry reported an issue ({{body.action}}):
Title: {{body.data.issue.title}}
Short ID: {{body.data.issue.shortId}}, level {{body.data.issue.level}}
Culprit: {{body.data.issue.culprit}}
Link: {{body.data.issue.web_url}}

Investigate it in this repository: find the code path that raises it, explain the root cause, and check whether a recent commit introduced or regressed it.
If the cause is clear, write a test that reproduces it, make a minimal fix, and open a pull request that links the Sentry issue. If not, summarize what you found and what you still need, such as a stack trace or a sample event.`;

const LINEAR_PROMPT = `Find a Linear issue that is ready for an agent: call list_issues for this project's tracker (open issues), and keep those labelled agent-ready that have no linked pull request yet. Take only the oldest one.
Read it with read_issue, implement it in this worktree with tests, open a pull request that references the issue, and link the issue to this thread with link_issue.
If no issue qualifies, say so in one line and stop.`;

/** Capy's starting points. Each one T3 can run locally opens the scheduled-task editor prefilled. */
export const AUTOMATION_TEMPLATES: ReadonlyArray<AutomationTemplate> = [
  {
    id: "weekly-dependency-updates",
    icon: PackageIcon,
    title: msg("Weekly dependency updates"),
    description: msg("Prepare small, safe dependency updates on a weekly cadence"),
    prompt: msg(
      "Find outdated dependencies, update the ones with low risk in small batches, run the tests, and open a pull request that lists each change and its changelog.",
    ),
    trigger: "schedule",
    draft: { scheduleMode: "fixed", timeOfDay: "09:00", weekdays: new Set([1]) },
  },
  {
    id: "custom-webhook-triage",
    icon: WebhookIcon,
    title: msg("Custom webhook triage"),
    description: msg("Classify and triage arbitrary external events through a secure webhook"),
    prompt: msg(
      "Read the webhook payload, classify the event, decide whether it needs action, and summarize what you found with links to the affected code.",
    ),
    trigger: "webhook",
    draft: { scheduleMode: "webhook" },
  },
  {
    id: "daily-standup-summary",
    icon: NewspaperIcon,
    title: msg("Daily standup summary"),
    description: msg("Summarize yesterday's commits, pull requests and open threads each morning"),
    prompt: msg(
      "Summarize what changed in this repository since the last weekday: merged pull requests, notable commits, failing checks and anything blocked. Keep it short enough to read at standup.",
    ),
    trigger: "schedule",
    draft: { scheduleMode: "fixed", timeOfDay: "09:00", weekdays: WEEKDAYS },
  },
  {
    id: "nightly-test-run",
    icon: FlaskConicalIcon,
    title: msg("Nightly test run"),
    description: msg("Run the full test suite overnight and report new failures"),
    prompt: msg(
      "Run the full test suite. If anything fails, find the commit that broke it, explain the failure, and propose a fix. Report flaky tests separately.",
    ),
    trigger: "schedule",
    draft: { scheduleMode: "fixed", timeOfDay: "02:00", weekdays: EVERY_DAY },
  },
  {
    id: "pr-review-sweep",
    icon: PullRequestGlyph.pullRequest,
    title: msg("PR review sweep"),
    description: msg("Review open pull requests that are waiting on feedback"),
    prompt: msg(
      "List the open pull requests waiting for review, review each one for bugs and missing tests, and leave a concise summary of what needs attention.",
    ),
    trigger: "schedule",
    draft: { scheduleMode: "fixed", timeOfDay: "16:00", weekdays: WEEKDAYS },
  },
  {
    id: "issue-triage",
    icon: CalendarClockIcon,
    title: msg("Triage new issues"),
    description: msg("Label and summarize issues opened since yesterday"),
    prompt: msg(
      "Look at the issues opened since yesterday, label them, find duplicates, and summarize which ones need a person first.",
    ),
    trigger: "schedule",
    draft: { scheduleMode: "fixed", timeOfDay: "09:30", weekdays: WEEKDAYS },
  },
  {
    id: "slack-customer-bug-triage",
    icon: HashIcon,
    title: msg("Slack customer bug triage"),
    description: msg(
      "Detect customer bug reports in Slack, investigate impact, and prepare a verified fix path",
    ),
    prompt: "",
    promptTemplate: SLACK_BUG_PROMPT,
    trigger: "slack",
    draft: { scheduleMode: "webhook", workspaceMode: "worktree" },
    setup: { steps: SLACK_STEPS },
  },
  {
    id: "slack-support-question-triage",
    icon: MessagesSquareIcon,
    title: msg("Slack support question triage"),
    description: msg(
      "Classify technical Slack questions and draft answers grounded in repository context",
    ),
    prompt: "",
    promptTemplate: SLACK_SUPPORT_PROMPT,
    trigger: "slack",
    draft: { scheduleMode: "webhook", workspaceMode: "root" },
    setup: { steps: SLACK_STEPS },
  },
  {
    id: "linear-issue-to-pr",
    icon: KanbanIcon,
    title: msg("Linear issue to PR"),
    description: msg(
      "Every hour, turn the oldest Linear issue labelled agent-ready into a scoped pull request",
    ),
    prompt: "",
    promptTemplate: LINEAR_PROMPT,
    trigger: "linear",
    draft: { scheduleMode: "interval", intervalMinutes: "60", workspaceMode: "worktree" },
    setup: {
      steps: [
        msg(
          "In Settings, under Source control, connect Linear as an issue tracker and bind it to the project this automation runs in.",
        ),
        msg("In Linear, add the label agent-ready to each issue an agent may implement."),
        msg(
          "Create the automation. Each hour it reads the project's open issues with T3 Code's issue tools, takes the oldest agent-ready issue without a pull request, and opens one.",
        ),
        msg("To use another label or pace, edit the prompt or the interval."),
      ],
      settingsLink: { label: msg("Open issue tracker settings"), to: "/settings/source-control" },
    },
  },
  {
    id: "sentry-issue-investigation",
    icon: BugIcon,
    title: msg("Sentry issue investigation"),
    description: msg("Investigate new or regressed Sentry issues and prepare verified fixes"),
    prompt: "",
    promptTemplate: SENTRY_PROMPT,
    trigger: "sentry",
    draft: {
      scheduleMode: "webhook",
      workspaceMode: "worktree",
      replayKey: "{{headers.request-id}}",
      signatureHeader: "sentry-hook-signature",
      signatureEncoding: "hex",
      signaturePrefix: "",
    },
    filters: [
      { path: "headers.sentry-hook-resource", op: "equals", value: "issue" },
      { path: "body.action", op: "in", value: ["created", "unresolved"] },
    ],
    setup: {
      steps: [
        msg("Create the automation, then copy its webhook URL from this panel."),
        msg(
          "In Sentry, open Settings, then Custom Integrations, and create an Internal Integration.",
        ),
        msg(
          "Paste the URL into Webhook URL, give the integration Read access to Issue & Event, check issue under Webhooks, and save.",
        ),
        msg(
          "Copy the integration's Client Secret. Edit this automation, turn on Require signature, and paste it as the secret; the sentry-hook-signature header is already set.",
        ),
        msg(
          "The filters already limit runs to issue events for new and regressed (unresolved) issues, and Sentry's request-id header stops duplicates.",
        ),
      ],
    },
  },
];
