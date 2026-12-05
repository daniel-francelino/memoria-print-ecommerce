import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { listInvoiceDocuments, registerInvoice } from "@/lib/erp/orders/invoices.functions";
import { registerInvoiceSchema, todayInLisbon } from "@/lib/erp/orders/invoices-schemas";
import { invoiceKindLabels, type InvoiceKind } from "@/lib/erp/orders/invoices-types";
import { QueryKey } from "@/lib/shared/query-keys";

const NO_DOCUMENT_HINT = "Anexe o PDF nas referências do pedido e volte aqui.";
const CHECK_DATA = "Confira os dados.";

export type InvoiceTarget = {
  orderId: string;
  orderNumber: string;
  orderVersion: number;
};

export function RegisterInvoiceDialog({
  target,
  kind,
  creditsInvoiceId,
  onClose,
}: {
  target: InvoiceTarget;
  kind: InvoiceKind;
  creditsInvoiceId?: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [series, setSeries] = useState("");
  const [number, setNumber] = useState("");
  const [issuedAt, setIssuedAt] = useState(todayInLisbon());
  const [issuerRef, setIssuerRef] = useState("");
  const [attachmentId, setAttachmentId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = invoiceKindLabels[kind];

  const documents = useQuery({
    queryKey: [QueryKey.ShopInvoices, target.orderId],
    queryFn: () => listInvoiceDocuments({ data: { orderId: target.orderId } }),
  });
  const options = documents.data?.ok
    ? documents.data.documents.map((item) => ({
        value: item.id,
        label: item.originalName ?? item.title,
      }))
    : [];
  const missingDocument = !documents.isPending && options.length === 0;

  async function submit() {
    const parsed = registerInvoiceSchema.safeParse({
      orderId: target.orderId,
      orderVersion: target.orderVersion,
      kind,
      creditsInvoiceId,
      series,
      number,
      issuedAt,
      issuerRef,
      attachmentId,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? CHECK_DATA);
      return;
    }
    setBusy(true);
    const result = await registerInvoice({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(`${label} registrada.`);
    await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopInvoices] });
    onClose();
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      icon={FileText}
      title={`Registrar ${label.toLowerCase()} de ${target.orderNumber}`}
      description="Informe os dados do documento emitido no software certificado. Depois de registrado, só pode ser anulado, com motivo."
      submitLabel="Registrar"
      busy={busy}
      submitDisabled={missingDocument}
      onSubmit={submit}
    >
      <TextField
        id="invoice-series"
        label="Série"
        value={series}
        onValueChange={setSeries}
        maxLength={20}
      />
      <TextField
        id="invoice-number"
        label="Número"
        required
        value={number}
        onValueChange={setNumber}
        maxLength={40}
      />
      <TextField
        id="invoice-issued-at"
        label="Data de emissão"
        required
        value={issuedAt}
        onValueChange={setIssuedAt}
        placeholder="AAAA-MM-DD"
        maxLength={10}
      />
      <TextField
        id="invoice-issuer"
        label="Software ou referência do emissor"
        required
        value={issuerRef}
        onValueChange={setIssuerRef}
        maxLength={80}
      />
      <SelectField
        id="invoice-document"
        label="PDF do documento"
        required
        value={attachmentId}
        onValueChange={setAttachmentId}
        options={options}
        placeholder="Escolha o PDF"
        error={missingDocument ? NO_DOCUMENT_HINT : undefined}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </FormDialog>
  );
}
