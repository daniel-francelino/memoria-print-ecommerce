import { SupportAttachment } from "@/components/site/shop/support/support-attachment";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDateTime } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { groupSupportMessages, supportAuthorLabel } from "@/lib/site/shop/support/support-view";
import { SupportAuthor, type SupportMessageView } from "@/lib/site/support/support-types";

export function SupportMessages({
  number,
  messages,
}: {
  number: number;
  messages: readonly SupportMessageView[];
}) {
  const texts = useShopTexts().support;
  const groups = groupSupportMessages(messages);

  return (
    <ol aria-label={texts.messagesLabel} className="flex flex-col gap-4">
      {groups.map((group) => {
        const isStaff = group.author === SupportAuthor.Staff;
        const groupId = group.messages[0]?.id;
        const labelId = `support-author-${groupId}`;
        return (
          <li
            key={groupId}
            aria-labelledby={labelId}
            className={cn(
              "flex flex-col gap-3 rounded-md border p-4",
              isStaff
                ? "border-l-4 border-borda border-l-terracota-escura bg-areia-escura"
                : "border-borda bg-areia-clara",
            )}
          >
            <p id={labelId} className="text-sm font-semibold text-tinta">
              {supportAuthorLabel(texts, group.author)}
            </p>
            {group.messages.map((message) => (
              <article key={message.id} className="flex flex-col gap-2">
                <time dateTime={message.createdAt} className="text-xs text-tinta-suave">
                  {formatDateTime(message.createdAt)}
                </time>
                <p className="whitespace-pre-wrap break-words text-tinta">{message.body}</p>
                {message.attachments.length > 0 ? (
                  <ul aria-label={texts.attachmentsShown} className="flex flex-wrap gap-3">
                    {message.attachments.map((attachment) => (
                      <li key={attachment.id}>
                        <SupportAttachment number={number} attachment={attachment} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </li>
        );
      })}
    </ol>
  );
}
