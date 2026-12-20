import type { CSSProperties } from "react";

export type ChartPattern = "solid" | "stripes" | "dots" | "grid";

export type ChartSeriesStyle = {
  color: string;
  pattern: ChartPattern;
};

export const CHART_OUTLINE = "var(--tinta-suave)";
export const CHART_BACKDROP = "var(--areia-clara)";

export const CHART_SERIES: readonly ChartSeriesStyle[] = [
  { color: "var(--terracota)", pattern: "solid" },
  { color: "var(--cacto)", pattern: "stripes" },
  { color: "var(--areia-escura)", pattern: "dots" },
  { color: "var(--terracota-escura)", pattern: "grid" },
];

export const seriesStyleOf = (index: number): ChartSeriesStyle =>
  CHART_SERIES[index % CHART_SERIES.length] as ChartSeriesStyle;

const STRIPE_WIDTH = 4;
const STRIPE_GAP = 2;
const DOT_SIZE = 6;

export const patternCssOf = (style: ChartSeriesStyle): CSSProperties => {
  if (style.pattern === "stripes") {
    return {
      backgroundColor: style.color,
      backgroundImage: `repeating-linear-gradient(45deg, ${style.color} 0 ${STRIPE_WIDTH}px, ${CHART_BACKDROP} ${STRIPE_WIDTH}px ${STRIPE_WIDTH + STRIPE_GAP}px)`,
    };
  }
  if (style.pattern === "dots") {
    return {
      backgroundColor: style.color,
      backgroundImage: `radial-gradient(${CHART_OUTLINE} 1px, transparent 1.5px)`,
      backgroundSize: `${DOT_SIZE}px ${DOT_SIZE}px`,
    };
  }
  if (style.pattern === "grid") {
    return {
      backgroundColor: style.color,
      backgroundImage: `linear-gradient(${CHART_BACKDROP} 1px, transparent 1px), linear-gradient(90deg, ${CHART_BACKDROP} 1px, transparent 1px)`,
      backgroundSize: `${DOT_SIZE}px ${DOT_SIZE}px`,
    };
  }
  return { backgroundColor: style.color };
};
