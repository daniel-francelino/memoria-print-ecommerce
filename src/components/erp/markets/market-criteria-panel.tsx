import { useRouter } from "@tanstack/react-router";
import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  ListChecks,
  Pencil,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Section } from "@/components/erp/fairs/fair-panels-shared";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { SelectField, TextAreaField } from "@/components/shared/admin/form-fields";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";
import { Button } from "@/components/shared/ui/button";
import { joinCodes } from "@/lib/erp/markets/format";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { setMarketCriterion } from "@/lib/erp/markets/markets.functions";
import { setMarketCriterionSchema } from "@/lib/erp/markets/schemas";
import type { MarketCriterionRow, MarketDetail } from "@/lib/erp/markets/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate } from "@/lib/shared/format";
import {
  canSetCriterionStatus,
  isCriterionStatusAllowed,
  isGateLocked,
  unmetCriteria,
} from "@/lib/shared/markets/rules";
import {
  CRITERION_CODES,
  CRITERION_EVIDENCE_MAX,
  CriterionStatus,
  criterionCodeLabels,
  criterionStatusLabels,
} from "@/lib/shared/markets/types";

const styles: Record<CriterionStatus, { icon: LucideIcon; tone: StatusTone }> = {
  [CriterionStatus.Pending]: { icon: CircleDashed, tone: "warning" },
  [CriterionStatus.Met]: { icon: CircleCheck, tone: "success" },
  [CriterionStatus.NotApplicable]: { icon: CircleSlash, tone: "neutral" },
};

export function MarketCriteriaPanel({ market }: { market: MarketDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const [editing, setEditing] = useState<MarketCriterionRow | null>(null);
  const [status, setStatus] = useState<CriterionStatus>(CriterionStatus.Met);
  const [evidence, setEvidence] = useState("");
  const [error, setError] = useState<string | null>(null);

  const canEdit = can(auth, Action.Markets.Configure);
  const locked = isGateLocked(market.state);
  const missing = unmetCriteria(market.criteria);

  function edit(item: MarketCriterionRow) {
    setEditing(item);
    setStatus(canSetCriterionStatus(market.state, item.status) ? item.status : CriterionStatus.Met);
    setEvidence(item.evidence ?? "");
    setError(null);
  }

  async function submit() {
    if (!editing) return;
    setError(null);
    const parsed = setMarketCriterionSchema.safeParse({
      marketId: market.id,
      code: editing.code,
      status,
      evidence: evidence.trim() || null,
    });
    if (!parsed.success) {
      setError(`A evidência pode ter no máximo ${CRITERION_EVIDENCE_MAX} caracteres.`);
      return;
    }
    if (status !== CriterionStatus.Pending && !parsed.data.evidence) {
      setError("Indique a evidência que comprova o critério.");
      return;
    }
    const ok = await action.run(() => setMarketCriterion({ data: parsed.data }), {
      success: "Critério atualizado.",
      after: () => router.invalidate(),
    });
    if (ok) setEditing(null);
  }

  const options = Object.values(CriterionStatus)
    .filter(
      (value) =>
        editing &&
        isCriterionStatusAllowed(editing.code, value) &&
        canSetCriterionStatus(market.state, value),
    )
    .map((value) => ({ value, label: criterionStatusLabels[value] }));

  return (
    <Section
      title="Critérios para abrir"
      icon={ListChecks}
      tip={{
        label: "Sobre os critérios",
        content:
          "Para abrir em piloto ou aberto, cada critério tem de estar cumprido ou, no caso do E11, não se aplicar.",
      }}
    >
      <div className="space-y-1 text-sm">
        <p className="font-medium text-foreground">
          {CRITERION_CODES.length - missing.length} de {CRITERION_CODES.length} cumpridos
        </p>
        {missing.length > 0 ? (
          <p className="text-muted-foreground">Faltam: {joinCodes(missing)}.</p>
        ) : null}
        <p className="text-muted-foreground">«Não se aplica» só vale para o E11.</p>
      </div>
      {locked ? (
        <p className="text-sm text-muted-foreground">
          Com o mercado em {market.state === "pilot" ? "piloto" : "aberto"}, um critério não volta a
          pendente. Pause o mercado antes de rever.
        </p>
      ) : null}
      <ul className="divide-y divide-border">
        {market.criteria.map((item) => {
          const { icon, tone } = styles[item.status];
          return (
            <li key={item.code} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium text-foreground">
                  {item.code} · {criterionCodeLabels[item.code]}
                </p>
                {item.evidence ? (
                  <p className="text-sm text-muted-foreground">{item.evidence}</p>
                ) : null}
                {item.verifiedAt ? (
                  <p className="text-xs text-muted-foreground">
                    Verificado em {formatDate(item.verifiedAt)}
                  </p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge tone={tone} icon={icon}>
                  {criterionStatusLabels[item.status]}
                </StatusBadge>
                {canEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => edit(item)}
                    aria-label={`Atualizar critério ${item.code}`}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    Atualizar
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      <FormDialog
        open={editing !== null}
        onOpenChange={(next) => {
          if (!next) setEditing(null);
        }}
        icon={ListChecks}
        title={editing ? `${editing.code} · ${criterionCodeLabels[editing.code]}` : "Critério"}
        description="Marque o critério com a evidência que o comprova."
        busy={action.busy}
        submitLabel="Salvar"
        onSubmit={() => void submit()}
      >
        <SelectField
          id="criterion-status"
          label="Estado"
          required
          value={status}
          onValueChange={(value) => setStatus(value as CriterionStatus)}
          options={options}
          disabled={action.busy}
        />
        <TextAreaField
          id="criterion-evidence"
          label={status === CriterionStatus.Pending ? "Evidência" : "Evidência (obrigatória)"}
          rows={4}
          maxLength={CRITERION_EVIDENCE_MAX}
          value={evidence}
          onValueChange={setEvidence}
          disabled={action.busy}
          error={error ?? undefined}
        />
      </FormDialog>
    </Section>
  );
}
