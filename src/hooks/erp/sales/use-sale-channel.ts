import { useEffect, useState } from "react";
import type { ChannelOption } from "@/lib/erp/sales/types";
import { StoredKey } from "@/lib/shared/stored-keys";
import { readStoredText, writeStoredText } from "@/lib/shared/stored";

const FAIR_CHANNEL = "fair";

const remembered = (key: string) => readStoredText(key, "session") ?? "";
const remember = (key: string, value: string) => writeStoredText(key, value, "session");

export function useSaleChannel(channels: ChannelOption[], inFair: boolean) {
  const [channel, setChannel] = useState(() => {
    if (inFair) return FAIR_CHANNEL;
    const saved = remembered(StoredKey.SalesChannel);
    return channels.some((item) => item.key === saved) ? saved : (channels[0]?.key ?? "direct");
  });
  const [fair, setFair] = useState(() => remembered(StoredKey.SalesFair));

  useEffect(() => {
    if (!inFair) remember(StoredKey.SalesChannel, channel);
  }, [channel, inFair]);
  useEffect(() => {
    if (!inFair) remember(StoredKey.SalesFair, fair);
  }, [fair, inFair]);

  return { channel, setChannel, fair, setFair, needsFair: channel === FAIR_CHANNEL };
}

export type SaleChannel = ReturnType<typeof useSaleChannel>;
