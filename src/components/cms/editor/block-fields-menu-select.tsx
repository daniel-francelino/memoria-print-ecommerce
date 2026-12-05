import { useQuery } from "@tanstack/react-query";
import { SelectField } from "@/components/shared/admin/form-fields";
import { listSiteMenus } from "@/lib/cms/menus/menus.functions";
import { QueryKey } from "@/lib/shared/query-keys";

export function MenuSelect({
  id,
  label,
  value,
  onChange,
  optional,
  error,
  disabled,
}: {
  id: string;
  label: string;
  value: string | null;
  onChange: (next: string | null) => void;
  optional?: boolean | undefined;
  error?: string | undefined;
  disabled?: boolean | undefined;
}) {
  const menus = useQuery({
    queryKey: [QueryKey.SiteMenus],
    queryFn: () => listSiteMenus(),
    staleTime: 30_000,
  });
  const list = menus.data?.ok ? menus.data.menus : [];
  return (
    <SelectField
      id={id}
      label={label}
      value={value ?? "none"}
      onValueChange={(next) => onChange(next === "none" ? null : next)}
      options={[
        ...(optional ? [{ value: "none", label: "Nenhum menu" }] : []),
        ...list.map((menu) => ({ value: menu.id, label: menu.name })),
      ]}
      placeholder={menus.isLoading ? "Carregando…" : "Escolha o menu"}
      error={error}
      disabled={disabled || menus.isLoading}
    />
  );
}
