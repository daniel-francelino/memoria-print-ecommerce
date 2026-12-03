export const redirectLocation = (origin: string | null, path: string): string =>
  origin ? `${origin}${path}` : path;
