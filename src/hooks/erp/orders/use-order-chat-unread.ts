import { useQuery } from "@tanstack/react-query";

import { ChatAuthor } from "@/lib/erp/orders/chat-types";
import { listOrderChat } from "@/lib/erp/orders/chat.functions";

/**
 * How many messages of the customer the team has not read yet, to show on the tab of the conversation
 * even when it is closed. It shares its data with the conversation panel (same key), so opening the
 * tab does not ask for it again.
 */
export const useOrderChatUnread = (orderId: string, enabled: boolean) => {
  const query = useQuery({
    queryKey: ["order-chat", orderId],
    queryFn: () => listOrderChat({ data: { orderId } }),
    enabled,
    refetchInterval: () => (document.visibilityState === "visible" ? 5000 : false),
    refetchOnWindowFocus: true,
  });
  const chat = query.data?.ok ? query.data.chat : null;
  if (!chat) return 0;
  return chat.messages.filter(
    (message) =>
      message.author === ChatAuthor.Customer && !message.deleted && message.number > chat.teamRead,
  ).length;
};
