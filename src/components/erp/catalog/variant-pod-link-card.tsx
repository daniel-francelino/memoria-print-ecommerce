import { Link2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  InlineNote,
  NETWORK_ERROR_MESSAGE,
  ToneBadge,
  type Tone,
} from "@/components/erp/catalog/external-supply-parts";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { SectionCard } from "@/components/shared/admin/section-card";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { WhyDisabled } from "@/components/shared/admin/why-disabled";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  buildPodSpec,
  canCreateLink,
  isRetiredLink,
  RETIRED_LINK_NOTE,
  SAVE_RESETS_DESTINATIONS_NOTE,
  specOrProductChanged,
  transitionDescription,
  EXTERNAL_SUPPLY_ONLY_NOTE,
  INSPECT_PRODUCT_BUSY_LABEL,
  PREFILL_APPLY_LABEL,
  PREFILL_NOTE,
  PREFILL_TITLE,
  SUGGEST_BUSY_LABEL,
  SUGGEST_EMPTY_NOTE,
  SUGGEST_LABEL,
  SUGGEST_PROVISIONAL_NOTE,
  SUGGEST_TITLE,
  SUGGEST_TRUNCATED_NOTE,
  SUGGEST_UNMAPPED_NOTE,
  SUGGEST_USE_LABEL,
  candidateLine,
  prefillDiffers,
  prefillLine,
  INSPECT_PRODUCT_LABEL,
  INSPECT_PRODUCT_NEEDS_UID_NOTE,
  INSPECT_SAVE_VALIDATES_NOTE,
  SNAPSHOT_EMPTY_NOTE,
  SNAPSHOT_TITLE,
  snapshotLines,
  linkStatusLabel,
  linkTransitions,
  LINK_LOCKED_BY_PRICE_NOTE,
  orientationLabels,
  printFormatLabels,
  specToForm,
  validateProductUid,
  type LinkTransition,
  type PodSpecForm,
} from "@/lib/erp/catalog/external-supply-view";
import { Supply } from "@/lib/erp/catalog/types";
import { PRINT_FORMATS, PRINT_ORIENTATIONS } from "@/lib/erp/pod/file-spec";
import { proposePrintSpec } from "@/lib/erp/pod/file-spec-prefill";
import {
  getPodVariantHints,
  inspectPodProduct,
  linkVariantToPod,
  setPodLinkStatus,
  suggestPodProducts,
} from "@/lib/erp/pod/links.functions";
import type { PodSuggestion } from "@/lib/erp/pod/product-suggest";
import { QueryKey } from "@/lib/shared/query-keys";
import { readSnapshot, type PodProductView } from "@/lib/erp/pod/product-inspect";
import {
  POD_PRODUCT_UID_MAX,
  PodDestinationStatus,
  PodLinkStatus,
  podEnvironmentLabels,
  type PodLinkView,
  type PodProviderView,
} from "@/lib/erp/pod/types";

const statusTone: Record<PodLinkStatus, Tone> = {
  [PodLinkStatus.Draft]: "neutral",
  [PodLinkStatus.Verified]: "success",
  [PodLinkStatus.Retired]: "warning",
};

export function VariantPodLinkCard({
  variantId,
  supply,
  link,
  providers,
  canLink,
  onChanged,
}: {
  variantId: string;
  supply: string;
  link: PodLinkView | null;
  providers: PodProviderView[];
  canLink: boolean;
  onChanged: () => Promise<void>;
}) {
  const action = useServerAction();
  const external = supply === Supply.External;
  const retired = isRetiredLink(link);
  const editable = canLink && external && !retired;
  const [provider, setProvider] = useState(link?.provider ?? providers[0]?.code ?? "");
  const [productUid, setProductUid] = useState(link?.productUid ?? "");
  const [spec, setSpec] = useState<PodSpecForm>(() => specToForm(link?.spec));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<LinkTransition | null>(null);
  const [confirmingSave, setConfirmingSave] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [inspected, setInspected] = useState<PodProductView | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<PodSuggestion | null>(null);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  const hasVerifiedDestination =
    link?.destinations.some((item) => item.status === PodDestinationStatus.Verified) ?? false;
  const transitions = link ? linkTransitions(link.status, hasVerifiedDestination) : [];
  const selectedProvider = providers.find((item) => item.code === provider);

  const snapshot = inspected?.snapshot ?? readSnapshot(link?.spec);
  const hints = useQuery({
    queryKey: [QueryKey.PodLinks, "hints", variantId],
    queryFn: () => getPodVariantHints({ data: { variantId } }),
    enabled: editable,
  });
  const hintSize = hints.data?.ok === true ? hints.data.hints.sizeMm : null;
  const snapshotSize =
    snapshot && snapshot.widthMm !== null && snapshot.heightMm !== null
      ? { widthMm: snapshot.widthMm, heightMm: snapshot.heightMm }
      : null;
  const proposal = editable
    ? proposePrintSpec(
        snapshotSize ?? hintSize ?? { widthMm: 0, heightMm: 0 },
        snapshot?.orientation,
      )
    : null;

  const suggest = async () => {
    setSuggesting(true);
    setSuggestError(null);
    try {
      const result = await suggestPodProducts({ data: { variantId, provider } });
      if (result.ok) {
        setSuggestion(result.suggestion);
      } else {
        setSuggestion(null);
        setSuggestError(result.message);
      }
    } catch {
      setSuggestion(null);
      setSuggestError(NETWORK_ERROR_MESSAGE);
    } finally {
      setSuggesting(false);
    }
  };

  const pickCandidate = (uid: string) => {
    setProductUid(uid);
    setInspected(null);
    setInspectError(null);
  };

  const applyProposal = () => {
    if (!proposal) return;
    patchSpec({
      widthPx: String(proposal.widthPx),
      heightPx: String(proposal.heightPx),
      orientation: proposal.orientation,
    });
  };

  const inspect = async () => {
    const uidError = validateProductUid(productUid, POD_PRODUCT_UID_MAX);
    if (uidError) {
      setInspected(null);
      setInspectError(uidError);
      return;
    }
    setInspecting(true);
    setInspectError(null);
    try {
      const result = await inspectPodProduct({ data: { provider, productUid: productUid.trim() } });
      if (result.ok) {
        setInspected(result.product);
      } else {
        setInspected(null);
        setInspectError(result.message);
      }
    } catch {
      setInspected(null);
      setInspectError(NETWORK_ERROR_MESSAGE);
    } finally {
      setInspecting(false);
    }
  };

  const patchSpec = (patch: Partial<PodSpecForm>) =>
    setSpec((current) => ({ ...current, ...patch }));

  const toggleFormat = (format: PodSpecForm["formats"][number], checked: boolean) =>
    patchSpec({
      formats: checked ? [...spec.formats, format] : spec.formats.filter((item) => item !== format),
    });

  const validate = () => {
    const next: Record<string, string> = {};
    if (provider === "") next["provider"] = "Escolha o fornecedor.";
    const uidError = validateProductUid(productUid, POD_PRODUCT_UID_MAX);
    if (uidError) next["productUid"] = uidError;
    const built = buildPodSpec(spec);
    if (!built.ok) Object.assign(next, built.errors);
    setErrors(next);
    if (Object.keys(next).length > 0 || !built.ok) return null;
    return built.spec;
  };

  const submit = () => {
    const builtSpec = validate();
    if (!builtSpec) return;
    const needsConfirm =
      link !== null &&
      link.status === PodLinkStatus.Verified &&
      specOrProductChanged(link, productUid, spec);
    if (needsConfirm) {
      setConfirmingSave(true);
      return;
    }
    return persist(builtSpec);
  };

  const persist = (builtSpec: Record<string, unknown>) =>
    action.run(
      () =>
        linkVariantToPod({
          data: {
            variantId,
            provider,
            productUid: productUid.trim(),
            spec: builtSpec,
            version: link?.version ?? null,
          },
        }),
      { success: (result) => result.warning ?? "Vínculo registrado.", after: onChanged },
    );

  const changeStatus = async (transition: LinkTransition) => {
    if (!link) return false;
    return action.run(
      () =>
        setPodLinkStatus({
          data: { linkId: link.id, status: transition.status, version: link.version },
        }),
      { success: "Estado do vínculo atualizado.", after: onChanged },
    );
  };

  return (
    <SectionCard
      title="Vínculo com o fornecedor de impressão"
      icon={Link2}
      tip={{
        label: "Sobre o vínculo",
        content: (
          <p>
            Liga esta variação a um produto do fornecedor e guarda a especificação do arquivo de
            impressão. Alterar o produto ou a especificação volta os destinos para «Não verificado».
          </p>
        ),
      }}
      actions={
        link ? (
          <ToneBadge tone={statusTone[link.status]}>{linkStatusLabel(link.status)}</ToneBadge>
        ) : (
          <ToneBadge tone="neutral">Sem vínculo</ToneBadge>
        )
      }
    >
      {!external ? <InlineNote>{EXTERNAL_SUPPLY_ONLY_NOTE}</InlineNote> : null}
      {retired ? <InlineNote>{RETIRED_LINK_NOTE}</InlineNote> : null}
      {!canLink ? (
        <InlineNote>Você pode ver o vínculo, mas não tem permissão para alterá-lo.</InlineNote>
      ) : null}
      {providers.length === 0 ? (
        <InlineNote>Nenhum fornecedor de impressão cadastrado.</InlineNote>
      ) : (
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="pod-provider"
              label="Fornecedor"
              required
              value={provider}
              onValueChange={(value) => {
                setProvider(value);
                setInspected(null);
                setInspectError(null);
              }}
              disabled={!editable || link !== null}
              options={providers.map((item) => ({
                value: item.code,
                label: `${item.name}${item.active ? "" : " (inativo)"}`,
              }))}
              error={errors["provider"]}
            />
            <TextField
              id="pod-product-uid"
              label="Identificador do produto no fornecedor"
              required
              value={productUid}
              onValueChange={(value) => {
                setProductUid(value);
                setInspected(null);
                setInspectError(null);
              }}
              maxLength={POD_PRODUCT_UID_MAX}
              disabled={!editable}
              error={errors["productUid"]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!editable || inspecting || provider === ""}
              onClick={() => void inspect()}
            >
              {inspecting ? INSPECT_PRODUCT_BUSY_LABEL : INSPECT_PRODUCT_LABEL}
            </Button>
            {productUid.trim() === "" ? (
              <span className="text-xs text-muted-foreground">
                {INSPECT_PRODUCT_NEEDS_UID_NOTE}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!editable || suggesting || provider === ""}
              onClick={() => void suggest()}
            >
              {suggesting ? SUGGEST_BUSY_LABEL : SUGGEST_LABEL}
            </Button>
          </div>
          {suggestError ? (
            <p role="alert" className="text-xs text-destructive">
              {suggestError}
            </p>
          ) : null}
          {suggestion ? (
            <div className="space-y-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
              <p className="font-medium text-foreground">{SUGGEST_TITLE}</p>
              {suggestion.candidates.length === 0 ? (
                <p className="text-xs text-muted-foreground">{SUGGEST_EMPTY_NOTE}</p>
              ) : (
                <ul className="space-y-2">
                  {suggestion.candidates.map((candidate) => (
                    <li
                      key={candidate.productUid}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
                    >
                      <span className="break-all">{candidateLine(candidate)}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => pickCandidate(candidate.productUid)}
                      >
                        {SUGGEST_USE_LABEL}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {suggestion.truncated ? <InlineNote>{SUGGEST_TRUNCATED_NOTE}</InlineNote> : null}
              {suggestion.unmapped.length > 0 ? (
                <InlineNote>
                  {SUGGEST_UNMAPPED_NOTE} {suggestion.unmapped.join("; ")}.
                </InlineNote>
              ) : null}
              <InlineNote>{SUGGEST_PROVISIONAL_NOTE}</InlineNote>
            </div>
          ) : null}
          {inspectError ? (
            <p role="alert" className="text-xs text-destructive">
              {inspectError}
            </p>
          ) : null}
          <div className="space-y-1 rounded-lg border border-border bg-card px-4 py-3 text-sm">
            <p className="font-medium text-foreground">
              {SNAPSHOT_TITLE}
              {inspected?.title ? `: ${inspected.title}` : ""}
            </p>
            {snapshot && snapshotLines(snapshot).length > 0 ? (
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {snapshotLines(snapshot).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">{SNAPSHOT_EMPTY_NOTE}</p>
            )}
          </div>
          {selectedProvider ? (
            <InlineNote>
              Ambiente do fornecedor: {podEnvironmentLabels[selectedProvider.environment]}.{" "}
              {selectedProvider.active ? "Fornecedor ativo." : "Fornecedor inativo."}
            </InlineNote>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-4">
            <TextField
              id="pod-width"
              label="Largura (px)"
              required
              inputMode="numeric"
              value={spec.widthPx}
              onValueChange={(widthPx) => patchSpec({ widthPx })}
              disabled={!editable}
              error={errors["widthPx"]}
            />
            <TextField
              id="pod-height"
              label="Altura (px)"
              required
              inputMode="numeric"
              value={spec.heightPx}
              onValueChange={(heightPx) => patchSpec({ heightPx })}
              disabled={!editable}
              error={errors["heightPx"]}
            />
            <TextField
              id="pod-bleed"
              label="Sangria (px)"
              inputMode="numeric"
              value={spec.bleedPx}
              onValueChange={(bleedPx) => patchSpec({ bleedPx })}
              disabled={!editable}
              error={errors["bleedPx"]}
            />
            <SelectField
              id="pod-orientation"
              label="Orientação"
              value={spec.orientation}
              onValueChange={(value) =>
                patchSpec({ orientation: value as PodSpecForm["orientation"] })
              }
              disabled={!editable}
              options={PRINT_ORIENTATIONS.map((item) => ({
                value: item,
                label: orientationLabels[item],
              }))}
              error={errors["orientation"]}
            />
          </div>

          {proposal && prefillDiffers(proposal, spec) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">{PREFILL_TITLE}</p>
                <p className="text-xs text-muted-foreground">{prefillLine(proposal)}</p>
                <p className="text-xs text-muted-foreground">{PREFILL_NOTE}</p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={applyProposal}>
                {PREFILL_APPLY_LABEL}
              </Button>
            </div>
          ) : null}

          <FieldGroup legend="Formatos de arquivo" gap="sm" disabled={!editable}>
            <div className="flex flex-wrap gap-4">
              {PRINT_FORMATS.map((format) => (
                <div key={format} className="flex items-center gap-2">
                  <Checkbox
                    id={`pod-format-${format}`}
                    checked={spec.formats.includes(format)}
                    onCheckedChange={(checked) => toggleFormat(format, checked === true)}
                  />
                  <Label htmlFor={`pod-format-${format}`}>{printFormatLabels[format]}</Label>
                </div>
              ))}
            </div>
            {errors["formats"] ? (
              <p className="text-xs text-destructive">{errors["formats"]}</p>
            ) : null}
          </FieldGroup>

          <div className="flex flex-wrap items-center gap-2">
            {retired ? null : (
              <WhyDisabled reason={!external ? EXTERNAL_SUPPLY_ONLY_NOTE : null}>
                <Button type="submit" size="sm" disabled={!editable || action.busy}>
                  {canCreateLink(link) ? "Vincular variação" : "Salvar vínculo"}
                </Button>
              </WhyDisabled>
            )}
            {link
              ? transitions.map((transition) => (
                  <Button
                    key={transition.status}
                    type="button"
                    size="sm"
                    variant={transition.destructive ? "destructive" : "outline"}
                    disabled={!canLink || action.busy}
                    onClick={() => setPending(transition)}
                  >
                    {transition.label}
                  </Button>
                ))
              : null}
          </div>
          {link && link.status === PodLinkStatus.Draft && !hasVerifiedDestination ? (
            <InlineNote>
              Para marcar o vínculo como verificado, verifique ao menos um destino.
            </InlineNote>
          ) : null}
          <InlineNote>{INSPECT_SAVE_VALIDATES_NOTE}</InlineNote>
          {link ? <InlineNote>{LINK_LOCKED_BY_PRICE_NOTE}</InlineNote> : null}
        </form>
      )}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={pending ? `${pending.label}?` : ""}
        description={
          <p>{pending && link ? transitionDescription(pending.status, link.status) : ""}</p>
        }
        confirmLabel={pending?.label ?? "Confirmar"}
        destructive={pending?.destructive ?? false}
        busy={action.busy}
        onConfirm={async () => (pending ? await changeStatus(pending) : false)}
      />
      <ConfirmDialog
        open={confirmingSave}
        onOpenChange={setConfirmingSave}
        title="Salvar alterações do vínculo?"
        description={<p>{SAVE_RESETS_DESTINATIONS_NOTE}</p>}
        confirmLabel="Salvar vínculo"
        busy={action.busy}
        onConfirm={async () => {
          const builtSpec = validate();
          return builtSpec ? await persist(builtSpec) : false;
        }}
      />
    </SectionCard>
  );
}
