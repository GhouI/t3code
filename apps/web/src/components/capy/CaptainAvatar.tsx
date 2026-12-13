import { CAPTAIN_AVATAR_COLORS } from "../../capy/captainsStore";
import { cn } from "../../lib/utils";

const WORKING_DOTS = ["a", "b", "c", "d", "e", "f", "g", "h", "i"] as const;

/**
 * A Captain's avatar: their initial on one of the crew colors, with a small cap mark. `unread`
 * adds the blue dot for a request that waits on the user; `working` the corner grid of a busy crew.
 */
export function CaptainAvatar({
  name,
  avatar,
  className,
  unread = false,
  working = false,
}: {
  name: string;
  avatar: number;
  className?: string;
  unread?: boolean;
  working?: boolean;
}) {
  const [background, foreground] =
    CAPTAIN_AVATAR_COLORS[Math.abs(avatar) % CAPTAIN_AVATAR_COLORS.length]!;
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span aria-hidden className={cn("relative inline-flex size-8 shrink-0", className)}>
      <span
        className="relative inline-flex size-full items-center justify-center overflow-hidden rounded-md text-ui font-semibold select-none"
        style={{ background, color: foreground }}
      >
        <svg
          viewBox="0 0 32 32"
          className="pointer-events-none absolute inset-0 size-full opacity-25"
          aria-hidden
        >
          <path
            d="M4 13c2-6 7-9 12-9s10 3 12 9c-3-1.5-7.5-2.4-12-2.4S7 11.5 4 13Z"
            fill="currentColor"
          />
          <rect x="6" y="12.6" width="20" height="2.2" rx="1.1" fill="currentColor" />
        </svg>
        <span className="relative mt-1.5">{initial}</span>
        {working ? (
          <span
            className="absolute right-0 bottom-0 grid grid-cols-3 gap-px rounded-tl-sm bg-sidebar p-0.5"
            data-captain-working=""
          >
            {WORKING_DOTS.map((dot) => (
              <span key={dot} className="size-0.5 rounded-full bg-sidebar-muted-foreground" />
            ))}
          </span>
        ) : null}
      </span>
      {unread ? (
        <span className="absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-sidebar bg-primary" />
      ) : null}
    </span>
  );
}
