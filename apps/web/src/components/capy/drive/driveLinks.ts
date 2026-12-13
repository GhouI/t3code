import type { EnvironmentId } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";

import { useCopyToClipboard } from "../../../hooks/useCopyToClipboard";

/** Copies an in-app link to a drive scope or one of its files, for anyone signed in to this app. */
export function useCopyDriveLink() {
  const router = useRouter();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const copyLink = (environmentId: EnvironmentId, scope: string, file?: string) => {
    const { href } = router.buildLocation({
      to: "/drive/$environment/$scope",
      params: { environment: environmentId, scope },
      search: { file },
    });
    copyToClipboard(new URL(href, window.location.href).href, undefined);
  };
  return { copyLink, isCopied };
}
