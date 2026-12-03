import { Headset, User } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { formatDateTime } from "@/lib/shared/format";
import type { SupportAdminTicket } from "@/lib/site/support/support-admin-types";
import { SupportAuthor } from "@/lib/site/support/support-types";
import { cn } from "@/lib/shared/utils";
import { SupportAttachment } from "./support-attachment";
import { SupportText } from "./support-texts";

type Message = SupportAdminTicket["messages"][number];

function MessageItem({ message }: { message: Message }) {
  const isStaff = message.author === SupportAuthor.Staff;
  const Icon = isStaff ? Headset : User;
  const author = isStaff
    ? (message.authorName ?? SupportText.UnknownStaff)
    : SupportText.CustomerLabel;
  return (
    <li className={cn("flex", isStaff ? "justify-end" : "justify-start")}>
      <article
        className={cn(
          "w-full max-w-[85%] space-y-2 rounded-2xl border p-4",
          isStaff ? "border-azul/30 bg-azul/5" : "border-border bg-card",
        )}
      >
        <header className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 font-medium text-foreground">
            <Icon className="size-3.5" aria-hidden="true" />
            {isStaff ? `${SupportText.StaffLabel}: ${author}` : author}
          </span>
          <time dateTime={message.createdAt}>{formatDateTime(message.createdAt)}</time>
        </header>
        {message.redacted ? (
          <p className="text-sm italic text-muted-foreground">{SupportText.Redacted}</p>
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm text-foreground">{message.body}</p>
        )}
        {message.attachments.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {message.attachments.map((attachment) => (
              <li key={attachment.id}>
                <SupportAttachment attachmentId={attachment.id} name={attachment.name} />
              </li>
            ))}
          </ul>
        ) : null}
      </article>
    </li>
  );
}

export function SupportMessages({ messages }: { messages: Message[] }) {
  return (
    <SectionCard title={SupportText.MessagesTitle}>
      <ol className="space-y-3">
        {messages.map((message) => (
          <MessageItem key={message.id} message={message} />
        ))}
      </ol>
    </SectionCard>
  );
}
