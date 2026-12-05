import { useQuery } from "@tanstack/react-query";
import { ChatAuthor } from "@/lib/erp/orders/chat-types";
import { listOrderChat } from "@/lib/erp/orders/chat.functions";
import { QueryKey } from "@/lib/shared/query-keys";

export const useOrderChatUnread = (orderId: string, enabled: boolean) => {
  const query = useQuery({
    queryKey: [QueryKey.OrderChat, orderId],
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
