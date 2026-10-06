import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { saveFair } from "@/lib/fairs/fairs.functions";
import { saveFairSchema } from "@/lib/fairs/schemas";
import { fairKindLabels, type FairDetail, type FairKind } from "@/lib/fairs/types";

const NONE = "none";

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
  const text = (value: string, set: (value: string) => void) => ({
    value,
    onChange: (event: { target: { value: string } }) => touch(set)(event.target.value),
  });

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
        toast.success(fair ? "Feira guardada." : "Feira criada.");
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
        <legend className="font-display text-xl text-foreground">Identificação</legend>
        <Field
          id="fair-name"
          label="Nome"
          maxLength={160}
          error={form.errors["name"]}
          {...text(name, setName)}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            id="fair-edition"
            label="Edição (opcional)"
            maxLength={80}
            {...text(edition, setEdition)}
          />
          <Field
            id="fair-series"
            label="Série (opcional)"
            maxLength={120}
            hint="Edições com a mesma série comparam-se entre si."
            {...text(series, setSeries)}
          />
          <div className="space-y-1.5">
            <Label htmlFor="fair-kind">Tipo</Label>
            <Select value={kind} onValueChange={touch((value) => setKind(value as FairKind))}>
              <SelectTrigger id="fair-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(fairKindLabels) as FairKind[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {fairKindLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-4">
        <legend className="font-display text-xl text-foreground">Organização e local</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="fair-organizer"
            label="Organizador"
            maxLength={160}
            {...text(organizer, setOrganizer)}
          />
          <Field
            id="fair-contact"
            label="Contacto"
            maxLength={200}
            {...text(contact, setContact)}
          />
        </div>
        <Field
          id="fair-signup"
          label="Ligação de inscrição"
          maxLength={400}
          {...text(signupUrl, setSignupUrl)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="fair-venue"
            label="Espaço"
            maxLength={160}
            {...text(venueName, setVenueName)}
          />
          <Field id="fair-address" label="Morada" maxLength={300} {...text(address, setAddress)} />
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-4">
        <legend className="font-display text-xl text-foreground">Datas</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="fair-starts" label="Início" type="date" {...text(startsOn, setStartsOn)} />
          <Field
            id="fair-ends"
            label="Fim"
            type="date"
            error={form.errors["endsOn"]}
            {...text(endsOn, setEndsOn)}
          />
          <Field
            id="fair-application"
            label="Candidatura até"
            type="date"
            {...text(applicationDue, setApplicationDue)}
          />
          <Field id="fair-setup" label="Montagem" type="date" {...text(setupOn, setSetupOn)} />
          <Field
            id="fair-teardown"
            label="Desmontagem"
            type="date"
            {...text(teardownOn, setTeardownOn)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Alterar as datas fica registado no histórico. Para confirmar são precisos início, fim,
          local e responsável.
        </p>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-4">
        <legend className="font-display text-xl text-foreground">Equipa e condições</legend>
        <div className="space-y-1.5">
          <Label htmlFor="fair-responsible">Responsável</Label>
          <Select value={responsibleId} onValueChange={touch(setResponsibleId)}>
            <SelectTrigger id="fair-responsible">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Por indicar</SelectItem>
              {assignees.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="fair-stand"
            label="Dimensão da banca"
            maxLength={120}
            {...text(standSize, setStandSize)}
          />
          <Field id="fair-power" label="Eletricidade" maxLength={120} {...text(power, setPower)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fair-access">Acesso e logística</Label>
          <Textarea
            id="fair-access"
            rows={2}
            maxLength={1000}
            {...text(accessNotes, setAccessNotes)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fair-rules">Regras</Label>
          <Textarea id="fair-rules" rows={2} maxLength={2000} {...text(rules, setRules)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fair-notes">Notas</Label>
          <Textarea id="fair-notes" rows={2} maxLength={2000} {...text(notes, setNotes)} />
        </div>
        {fair ? (
          <div className="space-y-1.5">
            <Label htmlFor="fair-final">
              Notas finais (procura, artigos em falta, vale a pena voltar?)
            </Label>
            <Textarea
              id="fair-final"
              rows={3}
              maxLength={2000}
              {...text(finalNotes, setFinalNotes)}
            />
          </div>
        ) : null}
      </fieldset>

      <FormError message={form.error} />
      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={disabled || (!!fair && !dirty)}>
            <Save aria-hidden="true" />
            {form.busy ? "A salvar…" : "Salvar"}
          </Button>
        </div>
      )}
    </form>
  );
}
