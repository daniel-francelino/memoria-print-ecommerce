import { Link2 } from "lucide-react";
import { useState } from "react";
import { InlineNote, ToneBadge, type Tone } from "@/components/erp/catalog/external-supply-parts";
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
import { linkVariantToPod, setPodLinkStatus } from "@/lib/erp/pod/links.functions";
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

  const hasVerifiedDestination =
    link?.destinations.some((item) => item.status === PodDestinationStatus.Verified) ?? false;
  const transitions = link ? linkTransitions(link.status, hasVerifiedDestination) : [];
  const selectedProvider = providers.find((item) => item.code === provider);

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
      { success: "Vínculo registrado.", after: onChanged },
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
              onValueChange={setProvider}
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
              onValueChange={setProductUid}
              maxLength={POD_PRODUCT_UID_MAX}
              disabled={!editable}
              error={errors["productUid"]}
            />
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
