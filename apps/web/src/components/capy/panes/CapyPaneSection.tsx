import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { cn } from "~/lib/utils";

/** A pane's collapsible block: a 28px tinted header with title, count and one action. */
export function CapyPaneSection({
  title,
  count,
  action,
  children,
}: {
  title: ReactNode;
  count?: number | undefined;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="flex flex-col">
      <div className="flex h-7 w-full items-center rounded-md bg-capy-section">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-xs font-medium outline-none select-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="truncate text-foreground">{title}</span>
          {count === undefined ? null : (
            <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
          )}
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-100",
              !open && "-rotate-90",
            )}
          />
        </button>
        {action ? <span className="mr-1 flex shrink-0 items-center">{action}</span> : null}
      </div>
      {open ? <div className="flex flex-col pt-0.5">{children}</div> : null}
    </section>
  );
}

/** The small icon button on a pane section's header. */
export function CapyPaneSectionAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset [&_svg]:size-3.5"
        />
      }
      label={label}
    >
      {children}
    </SharedTooltipTrigger>
  );
}
