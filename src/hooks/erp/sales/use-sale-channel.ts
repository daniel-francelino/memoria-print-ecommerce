import { useEffect, useState } from "react";
import type { ChannelOption } from "@/lib/erp/sales/types";
import { attempt } from "@/lib/shared/attempt";

const CHANNEL_KEY = "memoria.sales.channel";
const FAIR_KEY = "memoria.sales.fair";
const FAIR_CHANNEL = "fair";

const remembered = (key: string) => {
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};
const remember = (key: string, value: string) => {
  attempt(() => {
    window.sessionStorage.setItem(key, value);
  });
};

export function useSaleChannel(channels: ChannelOption[], inFair: boolean) {
  const [channel, setChannel] = useState(() => {
    if (inFair) return FAIR_CHANNEL;
    const saved = remembered(CHANNEL_KEY);
    return channels.some((item) => item.key === saved) ? saved : (channels[0]?.key ?? "direct");
  });
  const [fair, setFair] = useState(() => remembered(FAIR_KEY));

  useEffect(() => {
    if (!inFair) remember(CHANNEL_KEY, channel);
  }, [channel, inFair]);
  useEffect(() => {
    if (!inFair) remember(FAIR_KEY, fair);
  }, [fair, inFair]);

  return { channel, setChannel, fair, setFair, needsFair: channel === FAIR_CHANNEL };
}

export type SaleChannel = ReturnType<typeof useSaleChannel>;
