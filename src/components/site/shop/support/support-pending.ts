export const PendingStatus = { Sending: "sending", Failed: "failed" } as const;
export type PendingStatus = (typeof PendingStatus)[keyof typeof PendingStatus];

export type PendingReply = {
  body: string;
  files: readonly File[];
  status: PendingStatus;
  baseCount: number;
};
