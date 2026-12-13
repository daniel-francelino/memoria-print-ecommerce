import { Globe } from "lucide-react";
import { useRef, useState } from "react";
import {
  InlineNote,
  NETWORK_ERROR_MESSAGE,
  ToneBadge,
  type Tone,
} from "@/components/erp/catalog/external-supply-parts";
import { SectionCard } from "@/components/shared/admin/section-card";
import { SelectField, TextAreaField, TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  DESTINATIONS_BLOCKED_ERROR,
  DESTINATIONS_BLOCKED_SUFFIX,
  DESTINATIONS_EMPTY_PROPOSAL_NOTE,
  DESTINATIONS_INSPECT_BUSY_LABEL,
  DESTINATIONS_INSPECT_LABEL,
  DESTINATIONS_NEED_INSPECTION_NOTE,
  DESTINATIONS_PROPOSED_NOTE,
  LINK_LOCKED_BY_PRICE_NOTE,
  validateDestination,
} from "@/lib/erp/catalog/external-supply-view";
import { inspectPodProduct, setPodDestination } from "@/lib/erp/pod/links.functions";
import type { PodProductView } from "@/lib/erp/pod/product-inspect";
import {
  POD_EVIDENCE_MAX,
  PodDestinationStatus,
  PodLinkStatus,
  podDestinationStatusLabels,
  type PodDestinationView,
  type PodLinkView,
} from "@/lib/erp/pod/types";
import { formatDateTime } from "@/lib/shared/format";

const tones: Record<PodDestinationStatus, Tone> = {
  [PodDestinationStatus.Unverified]: "neutral",
  [PodDestinationStatus.Verified]: "success",
  [PodDestinationStatus.Unavailable]: "negative",
};

type CountryOption = { code: string; name: string };

export function VariantPodDestinationsCard({
  link,
  countries,
  canLink,
  onChanged,
}: {
  link: PodLinkView | null;
  countries: CountryOption[];
  canLink: boolean;
  onChanged: () => Promise<void>;
}) {
  const action = useServerAction();
  const [country, setCountry] = useState("");
  const [status, setStatus] = useState<PodDestinationStatus>(PodDestinationStatus.Unverified);
  const [fulfillment, setFulfillment] = useState("");
  const [evidence, setEvidence] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [inspecting, setInspecting] = useState(false);
  const [inspected, setInspected] = useState<PodProductView | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const editable = canLink && link !== null && link.status !== PodLinkStatus.Retired;
  const current = link?.destinations.find((item) => item.country === country);

  const countryNames = new Map(countries.map((item) => [item.code, item.name]));
  const labelOf = (code: string) => {
    const name = countryNames.get(code);
    return name ? `${name} (${code})` : code;
  };
  const blockedCodes = new Set(inspected?.blockedDestinations ?? []);
  const baseOptions = inspected
    ? [
        ...inspected.proposedDestinations.map((code) => ({ value: code, label: labelOf(code) })),
        ...inspected.blockedDestinations.map((code) => ({
          value: code,
          label: `${labelOf(code)} · ${DESTINATIONS_BLOCKED_SUFFIX}`,
          disabled: status !== PodDestinationStatus.Unavailable,
        })),
      ]
    : countries.map((item) => ({ value: item.code, label: `${item.name} (${item.code})` }));
  const countryOptions =
    editing !== null && !baseOptions.some((item) => item.value === editing)
      ? [...baseOptions, { value: editing, label: labelOf(editing) }]
      : baseOptions;

  const inspect = async () => {
    if (!link) return;
    setInspecting(true);
    setInspectError(null);
    try {
      const result = await inspectPodProduct({
        data: { provider: link.provider, productUid: link.productUid },
      });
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

  const edit = (destination: PodDestinationView) => {
    setEditing(destination.country);
    setCountry(destination.country);
    setStatus(destination.status);
    setFulfillment(destination.fulfillmentCountry ?? "");
    setEvidence(destination.evidence ?? "");
    setErrors({});
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ block: "center" });
      formRef.current?.focus();
    });
  };

  const cancelEdit = () => {
    setEditing(null);
    setCountry("");
    setStatus(PodDestinationStatus.Unverified);
    setFulfillment("");
    setEvidence("");
    setErrors({});
  };

  const save = () => {
    if (!link) return;
    const next = validateDestination({ status, fulfillmentCountry: fulfillment, evidence });
    if (!/^[A-Z]{2}$/.test(country.trim().toUpperCase())) {
      next["country"] = "Escolha o país do destino.";
    }
    if (
      blockedCodes.has(country.trim().toUpperCase()) &&
      status !== PodDestinationStatus.Unavailable
    ) {
      next["country"] = DESTINATIONS_BLOCKED_ERROR;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const trimmedFulfillment = fulfillment.trim().toUpperCase();
    const trimmedEvidence = evidence.trim();
    return action.run(
      () =>
        setPodDestination({
          data: {
            linkId: link.id,
            country: country.trim().toUpperCase(),
            status,
            fulfillmentCountry: trimmedFulfillment === "" ? null : trimmedFulfillment,
            evidence: trimmedEvidence === "" ? null : trimmedEvidence,
            version: current?.version ?? null,
          },
        }),
      {
        success: "Destino salvo.",
        after: async () => {
          setEditing(null);
          await onChanged();
        },
      },
    );
  };

  return (
    <SectionCard
      title="Destinos por país"
      icon={Globe}
      tip={{
        label: "Sobre os destinos",
        content: (
          <p>
            Um destino só conta como pronto quando está «Verificado» e tem evidência registrada (por
            exemplo, o resultado de uma cotação ou a confirmação do fornecedor).
          </p>
        ),
      }}
    >
      {!link ? (
        <InlineNote>Vincule a variação ao fornecedor para registrar destinos.</InlineNote>
      ) : link.destinations.length === 0 ? (
        <InlineNote>Nenhum destino registrado ainda.</InlineNote>
      ) : (
        <ul className="space-y-2">
          {link.destinations.map((destination) => (
            <li
              key={destination.country}
              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm"
            >
              <div className="space-y-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{destination.country}</span>
                  <ToneBadge tone={tones[destination.status]}>
                    {podDestinationStatusLabels[destination.status]}
                  </ToneBadge>
                  {destination.fulfillmentCountry ? (
                    <span className="text-xs text-muted-foreground">
                      Produzido em {destination.fulfillmentCountry}
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {destination.evidence ?? "Sem evidência registrada."}
                  {destination.verifiedAt
                    ? ` · verificado em ${formatDateTime(destination.verifiedAt)}`
                    : ""}
                </p>
              </div>
              {editable ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Editar destino ${destination.country}`}
                  onClick={() => edit(destination)}
                >
                  Editar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {editable ? (
        <form
          ref={formRef}
          tabIndex={-1}
          aria-label="Registrar ou editar destino"
          className="space-y-4 border-t border-border pt-4 focus:outline-none"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={inspecting}
              onClick={() => void inspect()}
            >
              {inspecting ? DESTINATIONS_INSPECT_BUSY_LABEL : DESTINATIONS_INSPECT_LABEL}
            </Button>
          </div>
          {inspectError ? (
            <p role="alert" className="text-xs text-destructive">
              {inspectError}
            </p>
          ) : null}
          {inspected ? (
            <InlineNote>
              {inspected.proposedDestinations.length === 0
                ? DESTINATIONS_EMPTY_PROPOSAL_NOTE
                : DESTINATIONS_PROPOSED_NOTE}
            </InlineNote>
          ) : countryOptions.length === 0 ? (
            <InlineNote>{DESTINATIONS_NEED_INSPECTION_NOTE}</InlineNote>
          ) : null}
          {editing ? (
            <div className="flex flex-wrap items-center gap-2">
              <ToneBadge tone="neutral">Editando destino {editing}</ToneBadge>
              <Button type="button" size="sm" variant="ghost" onClick={cancelEdit}>
                Cancelar edição
              </Button>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            {countryOptions.length > 0 ? (
              <SelectField
                id="pod-destination-country"
                label="País"
                required
                value={country}
                onValueChange={setCountry}
                placeholder="Escolha o país"
                disabled={editing !== null}
                options={countryOptions}
                error={errors["country"]}
              />
            ) : (
              <TextField
                id="pod-destination-country"
                label="País (código de 2 letras)"
                required
                value={country}
                onValueChange={(value) => setCountry(value.toUpperCase())}
                maxLength={2}
                disabled={editing !== null}
                error={errors["country"]}
              />
            )}
            <SelectField
              id="pod-destination-status"
              label="Estado"
              required
              value={status}
              onValueChange={(value) => setStatus(value as PodDestinationStatus)}
              options={Object.values(PodDestinationStatus).map((item) => ({
                value: item,
                label: podDestinationStatusLabels[item],
              }))}
            />
            <TextField
              id="pod-destination-fulfillment"
              label="País de produção"
              value={fulfillment}
              onValueChange={(value) => setFulfillment(value.toUpperCase())}
              maxLength={2}
              placeholder="Opcional"
              error={errors["fulfillmentCountry"]}
            />
          </div>
          <TextAreaField
            id="pod-destination-evidence"
            label={
              status === PodDestinationStatus.Verified ? "Evidência (obrigatória)" : "Evidência"
            }
            value={evidence}
            onValueChange={setEvidence}
            maxLength={POD_EVIDENCE_MAX}
            rows={3}
            error={errors["evidence"]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={action.busy}>
              Salvar destino
            </Button>
          </div>
          <InlineNote>{LINK_LOCKED_BY_PRICE_NOTE}</InlineNote>
        </form>
      ) : link && !canLink ? (
        <InlineNote>Você não tem permissão para alterar destinos.</InlineNote>
      ) : null}
    </SectionCard>
  );
}
