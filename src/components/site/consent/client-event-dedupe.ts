export type ClientEventDeduper = { fresh: (key: string) => boolean };

export const createDeduper = (): ClientEventDeduper => {
  let last: string | null = null;
  return {
    fresh: (key) => {
      if (key === last) return false;
      last = key;
      return true;
    },
  };
};
