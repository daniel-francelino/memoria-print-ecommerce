import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ImageSlot } from "@/components/media/image-slot";
import { getVariantImage, saveVariantImage } from "@/lib/media/links.functions";
import { VariantForm } from "@/components/catalog/variant-form";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  activeStatusLabels,
  supplyLabels,
  type Variant,
  type VariantChange,
} from "@/lib/catalog/types";
import { deleteVariant, getVariant, setVariantStatus } from "@/lib/catalog/variants.functions";
import { formatDateTime, formatMoney } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/variants/$variantId")({
  head: adminHead("Variação"),
  beforeLoad: ({ context }) => requireAction(context, "variants.view"),
  loader: async ({ params }) => ({
    variant: await getVariant({ data: { id: params.variantId } }),
    image: await getVariantImage({ data: { variantId: params.variantId } }),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: VariantPage,
});

function VariantPage() {
  const { variant: result, image } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <EmptyState
        title="Variação indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/variants">Voltar às variações</Link>
          </Button>
        }
      />
    );
  }

  const { variant, changes, canSeeCosts } = result;
  const canEditCost = can(auth, "costs.view") && can(auth, "prices.update");

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <PageHeader
        title={`${variant.productName} · ${variant.label}`}
        description={`SKU ${variant.sku}`}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Variações", to: "/admin/variants" },
          { label: variant.sku },
        ]}
        actions={
          <>
            <ActiveStatusBadge status={variant.status} label={activeStatusLabels[variant.status]} />
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/products/$productId" params={{ productId: variant.productId }}>
                Ver produto
              </Link>
            </Button>
          </>
        }
      />

      <VariantForm
        key={`${variant.id}-${variant.version}`}
        variant={variant}
        canEdit={can(auth, "variants.update")}
        canEditPrice={can(auth, "prices.update")}
        canSeeCost={canSeeCosts}
        canEditCost={canEditCost}
      />

      {image.ok ? (
        <ImageSlot
          key={variant.id}
          title="Imagem da variação"
          description="Opcional, por exemplo a cor da t-shirt. Sem imagem própria, usa-se a principal do produto."
          image={image.image}
          fallback={image.fallback}
          canEdit={can(auth, "variants.update")}
          canPick={can(auth, "media.view")}
          onSave={(versionId, alt) =>
            saveVariantImage({ data: { variantId: variant.id, versionId, alt } })
          }
        />
      ) : null}

      <VariantStatusPanel variant={variant} />
      <ChangeHistory changes={changes} />
    </div>
  );
}

const fieldLabels: Record<string, string> = {
  price_cents: "Preço",
  cost_cents: "Custo estimado",
  sku: "SKU",
  supply: "Fornecimento",
  status: "Estado",
};

const display = (field: string, value: string | null) => {
  if (value === null) return "—";
  if (field === "price_cents" || field === "cost_cents") return formatMoney(Number(value));
  if (field === "supply") return supplyLabels[value as keyof typeof supplyLabels] ?? value;
  if (field === "status")
    return activeStatusLabels[value as keyof typeof activeStatusLabels] ?? value;
  return value;
};

function ChangeHistory({ changes }: { changes: VariantChange[] }) {
  return (
    <section aria-labelledby="variant-history" className="space-y-3">
      <h2 id="variant-history" className="font-display text-xl text-foreground">
        Histórico de alterações
      </h2>
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não houve alterações.</p>
      ) : (
        <ul className="space-y-2">
          {changes.map((change) => (
            <li
              key={change.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm"
            >
              <span>
                <span className="font-medium text-foreground">
                  {fieldLabels[change.field] ?? change.field}
                </span>
                <span className="ml-2 text-muted-foreground">
                  {display(change.field, change.oldValue)} →{" "}
                  {display(change.field, change.newValue)}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(change.changedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VariantStatusPanel({ variant }: { variant: Variant }) {
  const auth = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"status" | "delete" | null>(null);

  if (!can(auth, "variants.delete")) return null;
  const inactive = variant.status === "inactive";

  async function changeStatus() {
    setBusy(true);
    const res = await setVariantStatus({
      data: { id: variant.id, status: inactive ? "active" : "inactive" },
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(inactive ? "Variação reativada." : "Variação inativada.");
    await router.invalidate();
    return true;
  }

  async function remove() {
    setBusy(true);
    const res = await deleteVariant({ data: { id: variant.id } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(`Variação ${variant.sku} eliminada.`);
    await router.navigate({ to: "/admin/variants" });
    return true;
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Estado da variação</h2>
      <p className="text-sm text-muted-foreground">
        {inactive
          ? "Inativa: não aceita novas vendas nem encomendas."
          : "Ativa: disponível para novas vendas e encomendas. Inativar preserva o histórico."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => setConfirm("status")}>
          {inactive ? "Reativar variação" : "Inativar variação"}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => setConfirm("delete")}>
          Eliminar variação
        </Button>
      </div>

      <ConfirmDialog
        open={confirm === "status"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive={!inactive}
        busy={busy}
        title={inactive ? "Reativar variação?" : "Inativar variação?"}
        description={
          <p>
            {inactive
              ? `A variação ${variant.sku} volta a poder ser vendida.`
              : `A variação ${variant.sku} deixa de aceitar novas vendas e encomendas.`}
          </p>
        }
        confirmLabel={inactive ? "Reativar" : "Inativar"}
        onConfirm={changeStatus}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Eliminar variação?"
        description={
          <p>
            A variação {variant.sku} será eliminada de forma definitiva. Se já tem histórico, não é
            possível eliminá-la: inative-a.
          </p>
        }
        confirmLabel="Eliminar variação"
        onConfirm={remove}
      />
    </section>
  );
}
