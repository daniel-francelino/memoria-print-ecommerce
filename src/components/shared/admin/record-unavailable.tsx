import { Link, type LinkProps } from "@tanstack/react-router";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { Button } from "@/components/shared/ui/button";

/** Shown by a detail page when its record could not be loaded (missing, or no access). */
export function RecordUnavailable({
  title,
  message,
  backTo,
  backLabel,
}: {
  title: string;
  message: string;
  backTo: NonNullable<LinkProps["to"]>;
  backLabel: string;
}) {
  return (
    <EmptyState
      title={title}
      description={message}
      action={
        <Button asChild>
          <Link to={backTo}>{backLabel}</Link>
        </Button>
      }
    />
  );
}
