import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { cloneProduct } from "@/lib/erp/catalog/products.functions";
import { cloneProductSchema } from "@/lib/erp/catalog/schemas";

/**
 * Makes a draft copy of a product. The ficha and the attributes are always copied; the gallery and the
 * variations are optional. Copied variations get a suffix on the SKU (a SKU is unique) and no cost: an unknown
 * cost stays unknown. The copy opens right away so it can be adjusted.
 */
export function CloneProductDialog({
  product,
  onClose,
}: {
  /** The product to copy; `null` keeps the dialog closed. */
  product: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const auth = useAuth();
  const navigate = useNavigate();
  const canGallery = can(auth, "products.update");
  const canVariants = can(auth, "variants.create") && can(auth, "variants.view");

  const [name, setName] = useState("");
  const [copyGallery, setCopyGallery] = useState(true);
  const [copyVariants, setCopyVariants] = useState(false);
  const [suffix, setSuffix] = useState("-2");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each time the dialog opens for a product, start from its name with «(cópia)».
  const [seen, setSeen] = useState<string | null>(null);
  if (product && seen !== product.id) {
    setSeen(product.id);
    setName(`${product.name} (cópia)`.slice(0, 120));
    setError(null);
  }
  if (!product && seen !== null) setSeen(null);

  async function submit() {
    if (!product || busy) return;
    setError(null);
    const parsed = cloneProductSchema.safeParse({
      id: product.id,
      name,
      copyGallery: canGallery && copyGallery,
      copyVariants: canVariants && copyVariants,
      skuSuffix: suffix,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados.");
      return;
    }

    setBusy(true);
    const result = await cloneProduct({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Produto clonado como rascunho.");
    onClose();
    await navigate({ to: "/admin/products/$productId", params: { productId: result.id } });
  }

  return (
    <Dialog open={product !== null} onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Copy className="size-5 text-muted-foreground" aria-hidden="true" />
            Clonar produto
          </DialogTitle>
          <DialogDescription>
            Cria um rascunho novo a partir de «{product?.name}», com a mesma ficha e os mesmos
            atributos.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="clone-name">Nome do novo produto</Label>
          <Input
            id="clone-name"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        {canGallery ? (
          <div className="flex items-start gap-3">
            <Checkbox
              id="clone-gallery"
              checked={copyGallery}
              onCheckedChange={(checked) => setCopyGallery(checked === true)}
            />
            <Label htmlFor="clone-gallery" className="font-normal leading-snug">
              Copiar as imagens (as mesmas imagens ficam ligadas aos dois produtos)
            </Label>
          </div>
        ) : null}

        {canVariants ? (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <Checkbox
                id="clone-variants"
                checked={copyVariants}
                onCheckedChange={(checked) => setCopyVariants(checked === true)}
              />
              <Label htmlFor="clone-variants" className="font-normal leading-snug">
                Copiar as variações (opções, preço e fornecimento; sem custos). Os SKUs MP-… levam o
                código da nova arte
              </Label>
            </div>
            {copyVariants ? (
              <div className="space-y-1.5 pl-8">
                <Label htmlFor="clone-suffix">Sufixo para SKUs fora do padrão MP-…</Label>
                <Input
                  id="clone-suffix"
                  maxLength={20}
                  value={suffix}
                  onChange={(event) => setSuffix(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Um SKU no padrão MP-ARTE-… é refeito com o código da nova arte. Só os outros levam
                  este sufixo (PRINT-A4 passa a PRINT-A4{suffix || "-2"}), porque o SKU é único.
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        <FormError message={error} />

        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            <Copy aria-hidden="true" />
            {busy ? "Clonando…" : "Clonar produto"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
