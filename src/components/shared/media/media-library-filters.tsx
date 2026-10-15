import { ListToolbar } from "@/components/shared/admin/list-content";
import { ListFilters } from "@/components/shared/admin/list-filters";
import type {
  MediaKindFilter,
  MediaTab,
  MediaUsageFilter,
  useMediaLibrary,
} from "@/hooks/shared/media/use-media-library";
import { ALL } from "@/lib/shared/enums";
import { MediaStatus } from "@/lib/shared/media/types";

type Library = ReturnType<typeof useMediaLibrary>;

/** Tabs, search and the kind / usage filters of the media library. */
export function MediaLibraryFilters({ library }: { library: Library }) {
  const { list, kind, setKind, usage, setUsage } = library;
  return (
    <ListToolbar<MediaTab>
      tabs={[
        { value: MediaStatus.Active, label: "Ativos" },
        { value: MediaStatus.Archived, label: "Arquivados" },
        { value: ALL, label: "Todos" },
      ]}
      status={list.status}
      onStatusChange={list.setStatus}
      search={list.search}
      onSearchChange={list.setSearch}
      placeholder="Pesquisar por título ou etiqueta"
      extra={
        <ListFilters
          groups={[
            {
              id: "kind",
              label: "Tipo",
              value: kind,
              defaultValue: "all",
              options: [
                { value: "all", label: "Imagens e PDF" },
                { value: "image", label: "Só imagens" },
                { value: "document", label: "Só PDF" },
              ],
              onChange: (value) => {
                setKind(value as MediaKindFilter);
                list.setPage(1);
              },
            },
            {
              id: "usage",
              label: "Utilização",
              value: usage,
              defaultValue: "all",
              options: [
                { value: "all", label: "Com ou sem utilização" },
                { value: "unused", label: "Sem utilização" },
              ],
              onChange: (value) => {
                setUsage(value as MediaUsageFilter);
                list.setPage(1);
              },
            },
          ]}
        />
      }
    />
  );
}
