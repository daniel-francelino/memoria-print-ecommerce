import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { useState } from "react";
import { QueryGate, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import { NumberField, SelectField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  DEFAULT_ENDING_CENTS,
  DEFAULT_WARNING_BPS,
} from "@/lib/erp/markets/price-suggestions-schemas";
import { getPriceDrift } from "@/lib/erp/markets/price-suggestions.functions";
import { DriftBand, type PriceDriftRow } from "@/lib/erp/markets/price-suggestions-types";
import {
  CURRENCY_LABEL,
  DRIFT_ALL_OK,
  DRIFT_BLOCKED_TITLE,
  DRIFT_CURRENT,
  DRIFT_EMPTY,
  DRIFT_INTRO,
  DRIFT_LOAD_ERROR,
  DRIFT_MARGIN,
  DRIFT_OK_COUNT,
  DRIFT_OK_UNTRUSTED,
  DRIFT_REQUIRED,
  DRIFT_SHORTFALL,
  DRIFT_SUGGESTED,
  DRIFT_TITLE,
  DRIFT_UNKNOWN_TITLE,
  DRIFT_WARNING_TITLE,
  NO_CURRENCIES,
  RATE_AS_OF,
  WARNING_ACTIVATION_NOTE,
  WARNING_RATE_OLD,
  WARNING_BPS_HINT,
  WARNING_BPS_INVALID,
  WARNING_BPS_LABEL,
  isRateOld,
  parseWarningBps,
  statusLabel,
  trustWarnings,
} from "@/lib/erp/markets/price-suggestions-view";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const digits = (value: string) => value.replace(/\D/g, "").slice(0, 5);

const money = (cents: number | null, currency: string) =>
  cents === null ? "-" : formatMoney(cents, currency);

function DriftList({
  title,
  tone,
  rows,
  currency,
  band,
}: {
  title: string;
  tone: "negative" | "warning" | "neutral";
  rows: PriceDriftRow[];
  currency: string;
  band: DriftBand;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <ToneBadge tone={tone}>{rows.length}</ToneBadge>
        {title}
      </h3>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.priceId} className="rounded-xl border p-3 text-sm">
            <div className="font-medium">
              {row.productName} <span className="text-muted-foreground">{row.sku}</span>
            </div>
            {trustWarnings(row).length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1" title={WARNING_ACTIVATION_NOTE}>
                {trustWarnings(row).map((warning) => (
                  <ToneBadge key={warning} tone="warning">
                    {warning}
                  </ToneBadge>
                ))}
              </div>
            ) : null}
            <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <div>
                <dt className="inline text-muted-foreground">{DRIFT_CURRENT}: </dt>
                <dd className="inline">{money(row.priceCents, currency)}</dd>
              </div>
              {band === DriftBand.Blocked ? (
                <>
                  <div>
                    <dt className="inline text-muted-foreground">{DRIFT_SHORTFALL}: </dt>
                    <dd className="inline">{money(row.shortfallCents, currency)}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted-foreground">{DRIFT_SUGGESTED}: </dt>
                    <dd className="inline">{money(row.suggestedPriceCents, currency)}</dd>
                  </div>
                </>
              ) : null}
              {band === DriftBand.Warning ? (
                <>
                  <div>
                    <dt className="inline text-muted-foreground">{DRIFT_MARGIN}: </dt>
                    <dd className="inline">{money(row.marginCents, currency)}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted-foreground">{DRIFT_REQUIRED}: </dt>
                    <dd className="inline">{money(row.marginRequiredCents, currency)}</dd>
                  </div>
                </>
              ) : null}
              {band === DriftBand.Unknown ? (
                <div>
                  <dd className="inline">{statusLabel(row.status)}</dd>
                </div>
              ) : null}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PriceDriftCard({
  marketId,
  currencies,
}: {
  marketId: string;
  currencies: string[];
}) {
  const [currency, setCurrency] = useState(currencies[0] ?? "");
  const [bpsText, setBpsText] = useState(String(DEFAULT_WARNING_BPS));
  const warningBps = parseWarningBps(bpsText);
  const query = useQuery({
    queryKey: [QueryKey.PriceDrift, marketId, currency, warningBps],
    queryFn: () =>
      getPriceDrift({
        data: {
          marketId,
          currency,
          warningBps: warningBps ?? DEFAULT_WARNING_BPS,
          endingCents: DEFAULT_ENDING_CENTS,
        },
      }),
    enabled: currency !== "" && warningBps !== null,
  });

  return (
    <SectionCard title={DRIFT_TITLE} icon={Activity} className="space-y-4">
      <p className="text-sm text-muted-foreground">{DRIFT_INTRO}</p>
      {currencies.length === 0 ? (
        <p className="text-sm text-muted-foreground">{NO_CURRENCIES}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              id="price-drift-currency"
              label={CURRENCY_LABEL}
              value={currency}
              onValueChange={setCurrency}
              options={currencies.map((code) => ({ value: code, label: code }))}
            />
            <NumberField
              id="price-drift-bps"
              label={WARNING_BPS_LABEL}
              value={bpsText}
              onValueChange={(next) => setBpsText(digits(next))}
              hint={WARNING_BPS_HINT}
              error={warningBps === null ? WARNING_BPS_INVALID : undefined}
            />
          </div>
          {warningBps === null ? null : (
            <QueryGate
              result={query.data}
              isError={query.isError}
              onRetry={() => query.refetch()}
              errorTitle={DRIFT_LOAD_ERROR}
            >
              {({ drift }) => {
                const by = (band: DriftBand) => drift.rows.filter((row) => row.band === band);
                const blocked = by(DriftBand.Blocked);
                const warning = by(DriftBand.Warning);
                const unknown = by(DriftBand.Unknown);
                const untrustedOk = by(DriftBand.Ok).filter(
                  (row) => trustWarnings(row).length > 0,
                ).length;
                const fxRow = drift.rows.find((row) => row.fxAsOf);
                const fxAsOf = fxRow?.fxAsOf ?? null;
                const rateOld = isRateOld(fxRow?.fxRateAgeHours ?? null);
                if (drift.rows.length === 0)
                  return <p className="text-sm text-muted-foreground">{DRIFT_EMPTY}</p>;
                return (
                  <div className="space-y-4">
                    {fxAsOf ? (
                      <p className="text-xs text-muted-foreground">
                        {RATE_AS_OF} {formatDateTime(fxAsOf)}{" "}
                        {rateOld ? <ToneBadge tone="warning">{WARNING_RATE_OLD}</ToneBadge> : null}
                      </p>
                    ) : null}
                    <p className="text-sm text-muted-foreground">
                      {DRIFT_OK_COUNT} {by(DriftBand.Ok).length}
                      {blocked.length + warning.length + unknown.length === 0
                        ? ` · ${DRIFT_ALL_OK}`
                        : ""}
                    </p>
                    {untrustedOk > 0 ? (
                      <p className="flex items-center gap-2 text-sm">
                        <ToneBadge tone="warning">{untrustedOk}</ToneBadge>
                        {DRIFT_OK_UNTRUSTED}
                      </p>
                    ) : null}
                    <DriftList
                      title={DRIFT_BLOCKED_TITLE}
                      tone="negative"
                      rows={blocked}
                      currency={drift.currency}
                      band={DriftBand.Blocked}
                    />
                    <DriftList
                      title={DRIFT_WARNING_TITLE}
                      tone="warning"
                      rows={warning}
                      currency={drift.currency}
                      band={DriftBand.Warning}
                    />
                    <DriftList
                      title={DRIFT_UNKNOWN_TITLE}
                      tone="neutral"
                      rows={unknown}
                      currency={drift.currency}
                      band={DriftBand.Unknown}
                    />
                  </div>
                );
              }}
            </QueryGate>
          )}
        </>
      )}
    </SectionCard>
  );
}
