export const adminHead = (title: string) => () => ({
  meta: [{ title: `${title} · Memoria Print` }, { name: "robots", content: "noindex, nofollow" }],
});
