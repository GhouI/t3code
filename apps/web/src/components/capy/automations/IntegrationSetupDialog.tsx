import type { EnvironmentId, ScheduledTask } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { useGT, useLocale, useMessages } from "gt-react";
import { CheckIcon, PencilIcon, PlusIcon } from "lucide-react";

import { useClientSettings } from "../../../hooks/useSettings";
import { useEnvironmentQuery } from "../../../state/query";
import { serverEnvironment } from "../../../state/server";
import { WebhookEndpointField } from "../../settings/ScheduledTasksSettings";
import { scheduleLabel } from "../../settings/scheduledTasksSettings.logic";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import type { AutomationTemplate } from "./automationTemplates";

/**
 * How to connect an outside service to a template's automation: create it here, copy its webhook
 * URL once it exists, then follow the service's steps. Reopening shows the same automation.
 */
export function IntegrationSetupDialog({
  environmentId,
  template,
  onCreate,
  onEdit,
  onClose,
}: {
  environmentId: EnvironmentId;
  template: AutomationTemplate;
  onCreate: () => void;
  onEdit: (task: ScheduledTask) => void;
  onClose: () => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const locale = useLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const tasks = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
  );
  const title = messages(template.title);
  // The newest automation made from this template, matched by the title it starts with.
  const task =
    (tasks.data?.tasks ?? [])
      .filter((candidate) => candidate.title === title)
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  const steps = template.setup?.steps ?? [];
  const settingsLink = template.setup?.settingsLink;

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{gt`Set up ${{ title }}`}</DialogTitle>
          <DialogDescription>{messages(template.description)}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2 rounded-lg border border-border bg-capy-section p-3">
              {task ? (
                <>
                  <div className="flex min-w-0 items-center gap-2 text-ui">
                    <CheckIcon aria-hidden className="size-3.5 shrink-0 text-success" />
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {task.title}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {scheduleLabel(
                        task.schedule,
                        timestampFormat,
                        tasks.data?.timeZone,
                        task.nextRunAt,
                        messages,
                        locale,
                      )}
                    </span>
                    <Button size="xs" variant="ghost" onClick={() => onEdit(task)}>
                      <PencilIcon />
                      {gt`Edit`}
                    </Button>
                  </div>
                  {task.schedule.type === "webhook" ? (
                    <WebhookEndpointField environmentId={environmentId} task={task} />
                  ) : null}
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                    {template.trigger === "linear"
                      ? gt`Pick the project and model, then save. It runs on the schedule you set.`
                      : gt`Pick the project and model, then save. The webhook URL appears here.`}
                  </p>
                  <Button size="sm" onClick={onCreate}>
                    <PlusIcon />
                    {gt`Create automation`}
                  </Button>
                </div>
              )}
            </section>
            <ol className="flex flex-col gap-2.5">
              {steps.map((step, index) => (
                <li key={step} className="flex gap-2.5 text-ui text-foreground">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-medium text-muted-foreground tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 pt-0.5">{messages(step)}</span>
                </li>
              ))}
            </ol>
          </div>
        </DialogPanel>
        <DialogFooter>
          {settingsLink ? (
            <Button variant="ghost" render={<Link to={settingsLink.to} />}>
              {messages(settingsLink.label)}
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            {gt`Done`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
