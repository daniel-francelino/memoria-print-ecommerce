import { SupportAttachment } from "@/components/site/shop/support/support-attachment";
import { shopPopInClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDateTime, formatTime } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { SupportAuthor, type SupportMessageView } from "@/lib/site/support/support-types";

export function SupportBubble({
  number,
  author,
  message,
  first,
  animate,
}: {
  number: number;
  author: SupportAuthor;
  message: SupportMessageView;
  first: boolean;
  animate: boolean;
}) {
  const texts = useShopTexts().support;
  const isStaff = author === SupportAuthor.Staff;
  const authorLabel = isStaff ? texts.authors.staff : texts.authors.customer;
  return (
    <li className={cn("flex flex-col gap-1", isStaff ? "items-start" : "items-end")}>
      {first ? <p className="px-1 text-xs text-tinta-suave">{authorLabel}</p> : null}
      <div
        className={cn(
          "flex max-w-[85%] flex-col gap-2 rounded-2xl px-4 py-2.5 text-tinta sm:max-w-[75%]",
          isStaff
            ? "rounded-bl-md border border-borda bg-areia-escura"
            : "rounded-br-md bg-terracota/15",
          animate && shopPopInClass,
        )}
      >
        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.body}</p>
        {message.attachments.length > 0 ? (
          <ul aria-label={texts.attachmentsShown} className="flex flex-wrap gap-2">
            {message.attachments.map((attachment) => (
              <li key={attachment.id}>
                <SupportAttachment number={number} attachment={attachment} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <time
        dateTime={message.createdAt}
        title={formatDateTime(message.createdAt)}
        className="px-1 text-xs text-tinta-suave"
      >
        {formatTime(message.createdAt)}
      </time>
    </li>
  );
}
