import type { ReactNode } from "react";
import { FLAG_STRIPES, FlagColor, type FlagStripes } from "@/lib/analytics/overview/flag-colors";

const FLAG_WIDTH = 22;
const FLAG_HEIGHT = 15;

const stripesOf = ({ direction, colors }: FlagStripes): ReactNode =>
  colors.map((color, index) =>
    direction === "vertical" ? (
      <rect
        key={`${color}-${index}`}
        x={(FLAG_WIDTH / colors.length) * index}
        width={FLAG_WIDTH / colors.length}
        height={FLAG_HEIGHT}
        fill={color}
      />
    ) : (
      <rect
        key={`${color}-${index}`}
        y={(FLAG_HEIGHT / colors.length) * index}
        width={FLAG_WIDTH}
        height={FLAG_HEIGHT / colors.length}
        fill={color}
      />
    ),
  );

const SPAIN_BAND_Y = 3.75;
const SPAIN_BAND_HEIGHT = 7.5;
const PORTUGAL_GREEN_WIDTH = 9;
const BRAZIL_DIAMOND = "M11 1.8 20 7.5 11 13.2 2 7.5Z";

const CUSTOM_FLAGS: Record<string, ReactNode> = {
  PT: (
    <>
      <rect width={FLAG_WIDTH} height={FLAG_HEIGHT} fill={FlagColor.PtRed} />
      <rect width={PORTUGAL_GREEN_WIDTH} height={FLAG_HEIGHT} fill={FlagColor.PtGreen} />
      <circle
        cx={PORTUGAL_GREEN_WIDTH}
        cy={7.5}
        r={2.7}
        fill={FlagColor.PtYellow}
        stroke={FlagColor.White}
        strokeWidth={0.6}
      />
    </>
  ),
  ES: (
    <>
      <rect width={FLAG_WIDTH} height={FLAG_HEIGHT} fill={FlagColor.EsRed} />
      <rect
        y={SPAIN_BAND_Y}
        width={FLAG_WIDTH}
        height={SPAIN_BAND_HEIGHT}
        fill={FlagColor.EsYellow}
      />
    </>
  ),
  BR: (
    <>
      <rect width={FLAG_WIDTH} height={FLAG_HEIGHT} fill={FlagColor.BrGreen} />
      <path d={BRAZIL_DIAMOND} fill={FlagColor.BrYellow} />
      <circle cx={11} cy={7.5} r={3.2} fill={FlagColor.BrBlue} />
    </>
  ),
};

const artOf = (code: string): ReactNode => {
  const stripes = FLAG_STRIPES[code];
  return stripes ? stripesOf(stripes) : (CUSTOM_FLAGS[code] ?? null);
};

export function CountryFlag({ code }: { code: string }) {
  const art = artOf(code);
  if (!art) return null;
  return (
    <svg
      width={FLAG_WIDTH}
      height={FLAG_HEIGHT}
      viewBox={`0 0 ${FLAG_WIDTH} ${FLAG_HEIGHT}`}
      aria-hidden="true"
      className="shrink-0 rounded-[3px] shadow-[0_0_0_1px_rgba(70,48,31,0.2)]"
    >
      {art}
    </svg>
  );
}
