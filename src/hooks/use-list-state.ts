import { useState } from "react";

import { useDebouncedValue } from "./use-debounced-value";

/**
 * State of a server-paginated list: status tab, search box (debounced) and page. Changing the
 * status or the search always goes back to the first page.
 */
export const useListState = <S extends string>(initialStatus: S) => {
  const [status, setStatusValue] = useState<S>(initialStatus);
  const [search, setSearchValue] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  return {
    status,
    search,
    page,
    debouncedSearch,
    setPage,
    setStatus: (value: S) => {
      setStatusValue(value);
      setPage(1);
    },
    setSearch: (value: string) => {
      setSearchValue(value);
      setPage(1);
    },
  };
};
