import { githubAvatarUrl } from "@t3tools/contracts";
import { type ReactNode, useState } from "react";

import { cn } from "../lib/utils";

export function GitHubAvatar({
  login,
  alt,
  fallback,
  className,
}: {
  login: string;
  /** Leave out when nearby text already names the account. */
  alt?: string;
  fallback: ReactNode;
  className?: string;
}) {
  const src = githubAvatarUrl(login);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return fallback;
  return (
    <img
      src={src}
      alt={alt ?? ""}
      aria-hidden={alt === undefined ? true : undefined}
      // Keeps this server's address out of GitHub's request logs.
      referrerPolicy="no-referrer"
      className={cn("shrink-0 rounded-full bg-muted object-cover", className)}
      onError={() => setFailedSrc(src)}
    />
  );
}
