import { useRouter } from "@tanstack/react-router";
import { CalendarDays, MapPin, Save, Tent, Users, type LucideIcon } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { SelectField, TextAreaField, TextField } from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { saveFair } from "@/lib/erp/fairs/fairs.functions";
import { saveFairSchema } from "@/lib/erp/fairs/schemas";
import { fairKindLabels, type FairDetail, type FairKind } from "@/lib/erp/fairs/types";

const NONE = "none";

/** Title of a block of the form: an icon, the name and, when it helps, a tooltip. */
function Legend({
  icon: Icon,
  tip,
  children,
}: {
  icon: LucideIcon;
  tip?: { label: string; content: ReactNode };
  children: ReactNode;
}) {
  return (
    <legend className="flex items-center gap-2 heading-card text-foreground">
      <Icon className="size-5 text-argila" aria-hidden="true" />
      {children}
      {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
    </legend>
  );
}

/** Edition data. Creating and editing share the form; confirming a participation is a status change. */
export function FairForm({
  fair,
  assignees,
  readOnly = false,
  onSaved,
  onStateChange,
  id,
}: {
  fair?: FairDetail;
  assignees: { id: string; name: string }[];
  readOnly?: boolean;
  /** Runs after saving (in a side panel), with the id of a new fair. */
  onSaved?: (createdId?: string) => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Form id, so a button outside it (the panel footer) can submit it. */
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();

  const [name, setName] = useState(fair?.name ?? "");
  const [edition, setEdition] = useState(fair?.edition ?? "");
  const [series, setSeries] = useState(fair?.seriesName ?? "");
  const [kind, setKind] = useState<FairKind>(fair?.kind ?? "fair");
  const [organizer, setOrganizer] = useState(fair?.organizer ?? "");
  const [contact, setContact] = useState(fair?.contact ?? "");
  const [signupUrl, setSignupUrl] = useState(fair?.signupUrl ?? "");
  const [venueName, setVenueName] = useState(fair?.venueName ?? "");
  const [address, setAddress] = useState(fair?.address ?? "");
  const [startsOn, setStartsOn] = useState(fair?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(fair?.endsOn ?? "");
  const [applicationDue, setApplicationDue] = useState(fair?.applicationDue ?? "");
  const [setupOn, setSetupOn] = useState(fair?.setupOn ?? "");
  const [teardownOn, setTeardownOn] = useState(fair?.teardownOn ?? "");
  const [responsibleId, setResponsibleId] = useState(fair?.responsibleId ?? NONE);
  const [standSize, setStandSize] = useState(fair?.standSize ?? "");
  const [power, setPower] = useState(fair?.power ?? "");
  const [accessNotes, setAccessNotes] = useState(fair?.accessNotes ?? "");
  const [rules, setRules] = useState(fair?.rules ?? "");
  const [notes, setNotes] = useState(fair?.notes ?? "");
  const [finalNotes, setFinalNotes] = useState(fair?.finalNotes ?? "");
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  const touch =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setDirty(true);
    };

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      saveFairSchema,
      {
        ...(fair ? { id: fair.id, version: fair.version } : {}),
        name,
        edition,
        series,
        kind,
        organizer,
        contact,
        signupUrl,
        venueName,
        address,
        startsOn: startsOn || null,
        endsOn: endsOn || null,
        applicationDue: applicationDue || null,
        setupOn: setupOn || null,
        teardownOn: teardownOn || null,
        responsibleId: responsibleId === NONE ? null : responsibleId,
        standSize,
        power,
        accessNotes,
        rules,
        notes,
        finalNotes,
      },
      (data) => saveFair({ data }),
      async (result) => {
        toast.success(fair ? "Feira salva." : "Feira criada.");
        setDirty(false);
        if (onSaved) {
          await onSaved(fair ? undefined : result.id);
          return;
        }
        bypassUnsavedGuard();
        if (fair) await router.invalidate();
        else await router.navigate({ to: "/admin/fairs/$fairId", params: { fairId: result.id } });
      },
    );
  }

  const disabled = form.busy || readOnly;

  return (
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-6" : "space-y-6 rounded-2xl border border-border bg-card p-5"}
    >
      <fieldset disabled={disabled} className="space-y-4">
        <Legend icon={Tent}>Identificação</Legend>
        <TextField
          id="fair-name"
          label="Nome"
          required
          maxLength={160}
          error={form.errors["name"]}
          value={name}
          onValueChange={touch(setName)}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            id="fair-edition"
            label="Edição"
            maxLength={80}
            placeholder="Ex.: 2026"
            tip={{
              label: "Sobre a edição",
              content:
                "Opcional. O ano ou o número da edição, para distinguir de outras da mesma feira.",
            }}
            value={edition}
            onValueChange={touch(setEdition)}
          />
          <TextField
            id="fair-series"
            label="Série"
            maxLength={120}
            tip={{
              label: "Sobre a série",
              content: "Opcional. Edições com a mesma série comparam-se entre si no balanço.",
            }}
            value={series}
            onValueChange={touch(setSeries)}
          />
          <SelectField
            id="fair-kind"
            label="Tipo"
            value={kind}
            onValueChange={(value) => touch(setKind)(value as FairKind)}
            options={Object.entries(fairKindLabels).map(([value, label]) => ({ value, label }))}
            disabled={disabled}
          />
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-4">
        <Legend icon={MapPin}>Organização e local</Legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="fair-organizer"
            label="Organizador"
            maxLength={160}
            value={organizer}
            onValueChange={touch(setOrganizer)}
          />
          <TextField
            id="fair-contact"
            label="Contato"
            maxLength={200}
            tip={{
              label: "Sobre o contato",
              content: "Quem fala com a organização: nome, email ou telefone.",
            }}
            value={contact}
            onValueChange={touch(setContact)}
          />
        </div>
        <TextField
          id="fair-signup"
          label="Link de inscrição"
          type="text"
          inputMode="text"
          maxLength={400}
          placeholder="https://"
          tip={{
            label: "Sobre o link de inscrição",
            content: "A página onde se faz a candidatura, para a ter à mão.",
          }}
          value={signupUrl}
          onValueChange={(value) => touch(setSignupUrl)(value.replace(/\s/g, ""))}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="fair-venue"
            label="Espaço"
            maxLength={160}
            tip={{
              label: "Sobre o espaço",
              content: "O nome do local onde a feira acontece (pavilhão, praça, mercado).",
            }}
            value={venueName}
            onValueChange={touch(setVenueName)}
          />
          <TextField
            id="fair-address"
            label="Endereço"
            maxLength={300}
            autoComplete="off"
            value={address}
            onValueChange={touch(setAddress)}
          />
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-4">
        <Legend
          icon={CalendarDays}
          tip={{
            label: "Sobre as datas",
            content:
              "Alterar as datas fica registrado no histórico. Para confirmar são precisos início, fim, local e responsável.",
          }}
        >
          Datas
        </Legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DatePickerField
            id="fair-starts"
            label="Início"
            value={startsOn}
            onChange={(value) => touch(setStartsOn)(value)}
            clearable
            disabled={disabled}
          />
          <DatePickerField
            id="fair-ends"
            label="Fim"
            value={endsOn}
            onChange={(value) => touch(setEndsOn)(value)}
            clearable
            disabled={disabled}
            error={form.errors["endsOn"]}
          />
          <DatePickerField
            id="fair-application"
            label="Candidatura até"
            value={applicationDue}
            onChange={(value) => touch(setApplicationDue)(value)}
            clearable
            disabled={disabled}
          />
          <DatePickerField
            id="fair-setup"
            label="Montagem"
            value={setupOn}
            onChange={(value) => touch(setSetupOn)(value)}
            clearable
            disabled={disabled}
          />
          <DatePickerField
            id="fair-teardown"
            label="Desmontagem"
            value={teardownOn}
            onChange={(value) => touch(setTeardownOn)(value)}
            clearable
            disabled={disabled}
          />
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-4">
        <Legend icon={Users}>Equipe e condições</Legend>
        <SelectField
          id="fair-responsible"
          label="Responsável"
          value={responsibleId}
          onValueChange={touch(setResponsibleId)}
          options={[
            { value: NONE, label: "Por indicar" },
            ...assignees.map((person) => ({ value: person.id, label: person.name })),
          ]}
          disabled={disabled}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="fair-stand"
            label="Dimensão da banca"
            maxLength={120}
            placeholder="Ex.: 3 x 2 m"
            value={standSize}
            onValueChange={touch(setStandSize)}
          />
          <TextField
            id="fair-power"
            label="Eletricidade"
            maxLength={120}
            tip={{
              label: "Sobre a eletricidade",
              content:
                "Se a banca tem tomada, a potência disponível e se é preciso levar extensão.",
            }}
            value={power}
            onValueChange={touch(setPower)}
          />
        </div>
        <TextAreaField
          id="fair-access"
          label="Acesso e logística"
          rows={2}
          maxLength={1000}
          value={accessNotes}
          onValueChange={(value) => touch(setAccessNotes)(value)}
          disabled={disabled}
        />
        <TextAreaField
          id="fair-rules"
          label="Regras"
          rows={2}
          maxLength={2000}
          value={rules}
          onValueChange={(value) => touch(setRules)(value)}
          disabled={disabled}
        />
        <TextAreaField
          id="fair-notes"
          label="Notas"
          rows={2}
          maxLength={2000}
          value={notes}
          onValueChange={(value) => touch(setNotes)(value)}
          disabled={disabled}
        />
        {fair ? (
          <TextAreaField
            id="fair-final"
            label="Notas finais"
            tip={{
              label: "Sobre as notas finais",
              content: "O que ficou da edição: procura, artigos em falta e se vale a pena voltar.",
            }}
            rows={3}
            maxLength={2000}
            value={finalNotes}
            onValueChange={(value) => touch(setFinalNotes)(value)}
            disabled={disabled}
          />
        ) : null}
      </fieldset>

      <FormError message={form.error} />
      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={disabled || (!!fair && !dirty)} loading={form.busy} loadingLabel="Salvando…">
            <Save aria-hidden="true" />
            Salvar
          </Button>
        </div>
      )}
    </form>
  );
}
