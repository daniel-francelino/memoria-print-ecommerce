export const FlagColor = {
  PtRed: "#DA291C",
  PtGreen: "#046A38",
  PtYellow: "#FFE900",
  White: "#FFFFFF",
  EsRed: "#AA151B",
  EsYellow: "#F1BF00",
  FrBlue: "#0055A4",
  FrRed: "#EF4135",
  ItGreen: "#009246",
  ItRed: "#CE2B37",
  Black: "#000000",
  BeYellow: "#FAE042",
  BeRed: "#ED2939",
  IeGreen: "#169B62",
  IeOrange: "#FF883E",
  DeRed: "#DD0000",
  DeGold: "#FFCE00",
  NlRed: "#AE1C28",
  NlBlue: "#21468B",
  BrGreen: "#009C3B",
  BrYellow: "#FFDF00",
  BrBlue: "#002776",
} as const;

export type FlagStripes = { direction: "vertical" | "horizontal"; colors: readonly string[] };

export const FLAG_STRIPES: Record<string, FlagStripes> = {
  FR: { direction: "vertical", colors: [FlagColor.FrBlue, FlagColor.White, FlagColor.FrRed] },
  IT: { direction: "vertical", colors: [FlagColor.ItGreen, FlagColor.White, FlagColor.ItRed] },
  BE: { direction: "vertical", colors: [FlagColor.Black, FlagColor.BeYellow, FlagColor.BeRed] },
  IE: { direction: "vertical", colors: [FlagColor.IeGreen, FlagColor.White, FlagColor.IeOrange] },
  DE: { direction: "horizontal", colors: [FlagColor.Black, FlagColor.DeRed, FlagColor.DeGold] },
  NL: { direction: "horizontal", colors: [FlagColor.NlRed, FlagColor.White, FlagColor.NlBlue] },
};
