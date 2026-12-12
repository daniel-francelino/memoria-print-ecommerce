const FORBIDDEN_RANGES: readonly (readonly [number, number])[] = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x00ad, 0x00ad],
  [0x061c, 0x061c],
  [0x180e, 0x180e],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0xfeff, 0xfeff],
  [0xfff9, 0xfffb],
];

const isForbidden = (code: number) =>
  FORBIDDEN_RANGES.some(([from, to]) => code >= from && code <= to);

export const hasControlCharacters = (value: string) =>
  [...value].some((char) => isForbidden(char.codePointAt(0) ?? 0));
