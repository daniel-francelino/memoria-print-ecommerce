import { Link } from "@tanstack/react-router";
import { CircleAlert, TriangleAlert } from "lucide-react";

import { issueLocation } from "@/lib/cms/common/locations";
import type { SiteIssue } from "@/lib/shared/content/types";

/** Errors first (they block publishing), then warnings, each with a link to where it is fixed. */
export function SiteIssues({
  issues,
  onNavigate,
}: {
  issues: SiteIssue[];
  onNavigate?: () => void;
}) {
  const sorted = [...issues].sort((a, b) =>
    a.level === b.level ? 0 : a.level === "error" ? -1 : 1,
  );
  return (
    <ul className="space-y-2">
      {sorted.map((issue, index) => {
        const error = issue.level === "error";
        const Icon = error ? CircleAlert : TriangleAlert;
        return (
          <li key={`${issue.group}-${index}`} className="flex items-start gap-2 text-sm">
            <Icon
              className={
                error
                  ? "mt-0.5 size-4 shrink-0 text-destructive"
                  : "mt-0.5 size-4 shrink-0 text-terracota-escura"
              }
              aria-hidden
            />
            <span className="min-w-0 flex-1">
              <span className="sr-only">{error ? "A corrigir: " : "Atenção: "}</span>
              {issue.message}{" "}
              <Link
                {...issueLocation(issue)}
                onClick={onNavigate}
                className="whitespace-nowrap text-azul underline-offset-4 hover:underline"
              >
                Abrir
              </Link>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
