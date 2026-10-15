import { useEffect, useState } from "react";

import type { ChannelOption } from "@/lib/erp/sales/types";

const CHANNEL_KEY = "memoria.sales.channel";
const FAIR_KEY = "memoria.sales.fair";
const FAIR_CHANNEL = "fair";

/** The channel and fair stay for the session (they are only a convenience; never required to exist). */
const remembered = (key: string) => {
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};
const remember = (key: string, value: string) => {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    /* storage unavailable: nothing to do */
  }
};

/**
 * Channel (and the fair name or channel reference) of the sale. Inside a fair edition the channel
 * is fixed and nothing is remembered.
 */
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
