/** Head for backoffice pages: own title, kept out of search engines. */
export const adminHead = (title: string) => () => ({
  meta: [{ title: `${title} · Memoria Print` }, { name: "robots", content: "noindex, nofollow" }],
});
