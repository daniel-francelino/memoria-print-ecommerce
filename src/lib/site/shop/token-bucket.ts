export type TokenBucket = { take: () => boolean };

export const createTokenBucket = (
  capacity: number,
  refillPerSecond: number,
  now: () => number = Date.now,
): TokenBucket => {
  let tokens = capacity;
  let last = now();
  return {
    take: () => {
      const at = now();
      tokens = Math.min(capacity, tokens + ((at - last) / 1000) * refillPerSecond);
      last = at;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
};
