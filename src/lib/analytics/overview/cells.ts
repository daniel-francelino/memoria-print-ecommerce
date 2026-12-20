export const SMALL_CELL_LIMIT = 5;
export const BASIS_POINTS = 10_000;
export const NO_VALUE = "—";
export const SMALL_CELL_TEXT = `< ${SMALL_CELL_LIMIT}`;

export const GEO_MIN_CELL = 1;
export const GEO_SMALL_CELL_TEXT = `< ${GEO_MIN_CELL}`;

export const isSmallCell = (value: number) => value > 0 && value < SMALL_CELL_LIMIT;
export const isGeoSmallCell = (value: number) => value > 0 && value < GEO_MIN_CELL;
