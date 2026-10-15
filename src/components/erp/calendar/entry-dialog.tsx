import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarPlus, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { Textarea } from "@/components/shared/ui/textarea";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import {
  entryFormSchema,
  getCalendarEntry,
  listCalendarAssignees,
  saveCalendarEntry,
} from "@/lib/erp/calendar/calendar.functions";
import type { CalendarEntry } from "@/lib/erp/calendar/types";

const NONE = "none";

/** "09:30" → "10:30" (stays on the same day). */
const plusOneHour = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return `${String(Math.min((hours ?? 0) + 1, 23)).padStart(2, "0")}:${String(minutes ?? 0).padStart(2, "0")}`;
};
const REMINDERS = [
  { value: NONE, label: "Sem lembrete" },
  { value: "0", label: "No próprio dia" },
  { value: "1", label: "1 dia antes" },
  { value: "2", label: "2 dias antes" },
  { value: "7", label: "1 semana antes" },
];

/**
 * Creates or edits a free appointment. Everything else on the calendar is changed where it
 * comes from, so this is the only form the calendar has.
 */
export function EntryDialog({
  entryId,
  initialDate,
  initialTime,
  onClose,
}: {
  /** Absent when creating. */
  entryId?: string | undefined;
  initialDate: string;
  /** A slot clicked on the hours grid: the appointment starts at that time instead of lasting all day. */
  initialTime?: string | undefined;
  onClose: () => void;
}) {
  const loaded = useQuery({
    queryKey: ["calendar", "entry", entryId],
    queryFn: () => getCalendarEntry({ data: { id: entryId ?? "" } }),
    enabled: entryId !== undefined,
  });
  const people = useQuery({
    queryKey: ["calendar", "people"],
    queryFn: () => listCalendarAssignees(),
    staleTime: 5 * 60_000,
  });

  const waiting = entryId !== undefined && loaded.isLoading;
  const failed = entryId !== undefined && loaded.data && !loaded.data.ok;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="size-5 text-muted-foreground" aria-hidden="true" />
            {entryId ? "Editar compromisso" : "Novo compromisso"}
          </DialogTitle>
          <DialogDescription>
            Reuniões, lembretes e tudo o que não vem de uma encomenda, feira ou compra. Não salve
            aqui dados sensíveis.
          </DialogDescription>
        </DialogHeader>

        {waiting ? (
          <div className="space-y-3" role="status" aria-label="Carregando">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : failed ? (
          <p className="text-sm text-destructive" role="alert">
            {loaded.data && !loaded.data.ok ? loaded.data.message : ""}
          </p>
        ) : (
          <EntryForm
            entry={loaded.data?.ok ? loaded.data.entry : undefined}
            initialDate={initialDate}
            initialTime={initialTime}
            people={people.data?.ok ? people.data.people : []}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EntryForm({
  entry,
  initialDate,
  initialTime,
  people,
  onClose,
}: {
  entry: CalendarEntry | undefined;
  initialDate: string;
  initialTime: string | undefined;
  people: { id: string; name: string }[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useFormSubmit();

  const [title, setTitle] = useState(entry?.title ?? "");
  const [description, setDescription] = useState(entry?.description ?? "");
  const [startsOn, setStartsOn] = useState(entry?.startsOn ?? initialDate);
  const [endsOn, setEndsOn] = useState(entry?.endsOn ?? "");
  const [allDay, setAllDay] = useState(
    entry ? entry.startTime === null : initialTime === undefined,
  );
  const [startTime, setStartTime] = useState(entry?.startTime ?? initialTime ?? "09:00");
  const [endTime, setEndTime] = useState(
    entry?.endTime ?? (initialTime ? plusOneHour(initialTime) : ""),
  );
  const [visibility, setVisibility] = useState<"personal" | "team">(entry?.visibility ?? "team");
  const [assigneeId, setAssigneeId] = useState(entry?.assigneeId ?? NONE);
  const [remind, setRemind] = useState(
    entry?.remindDays === null || entry === undefined ? NONE : String(entry.remindDays),
  );

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void form.submit(
      entryFormSchema,
      {
        title,
        description,
        startsOn,
        endsOn: endsOn || null,
        startTime: allDay ? null : startTime || null,
        endTime: allDay ? null : endTime || null,
        visibility,
        assigneeId: visibility === "personal" || assigneeId === NONE ? null : assigneeId,
        remindDays: remind === NONE ? null : Number(remind),
      },
      (data) => saveCalendarEntry({ data: { entry: data, ...(entry ? { id: entry.id } : {}) } }),
      async () => {
        toast.success(entry ? "Compromisso salvo." : "Compromisso criado.");
        onClose();
        await queryClient.invalidateQueries({ queryKey: ["calendar"] });
      },
    );
  }

  return (
    <>
      <form
        id="calendar-entry-form"
        ref={form.formRef}
        onSubmit={submit}
        noValidate
        className="space-y-4"
      >
        <fieldset className="space-y-4" disabled={form.busy}>
          <legend className="sr-only">Compromisso</legend>
          <Field
            id="entry-title"
            label="Título"
            required
            error={form.errors["title"]}
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField
              id="entry-start"
              label="Data"
              required
              value={startsOn}
              onChange={setStartsOn}
              error={form.errors["startsOn"]}
            />
            <DatePickerField
              id="entry-end"
              label="Até (se durar mais de um dia)"
              clearable
              value={endsOn}
              onChange={setEndsOn}
              error={form.errors["endsOn"]}
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox checked={allDay} onCheckedChange={(checked) => setAllDay(checked === true)} />
            O dia todo
          </label>
          {allDay ? null : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="entry-time"
                label="Hora de início"
                type="time"
                error={form.errors["startTime"]}
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
              <Field
                id="entry-time-end"
                label="Hora de fim"
                type="time"
                error={form.errors["endTime"]}
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="entry-visibility">Quem vê</Label>
              <Select
                value={visibility}
                onValueChange={(value) => setVisibility(value as "personal" | "team")}
              >
                <SelectTrigger id="entry-visibility">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="team">Equipe</SelectItem>
                  <SelectItem value="personal">Só eu</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-assignee">Responsável</Label>
              <Select
                value={visibility === "personal" ? NONE : assigneeId}
                onValueChange={setAssigneeId}
                disabled={visibility === "personal"}
              >
                <SelectTrigger id="entry-assignee">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Sem responsável</SelectItem>
                  {people.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="entry-remind">Lembrete</Label>
            <Select value={remind} onValueChange={setRemind}>
              <SelectTrigger id="entry-remind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REMINDERS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Avisa só quem criou o compromisso, uma vez por dia (não à hora exata).
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="entry-description">Notas</Label>
            <Textarea
              id="entry-description"
              value={description}
              maxLength={1000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </fieldset>
        <FormError message={form.error} />
      </form>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={form.busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" /> Voltar{" "}
        </Button>
        <Button type="submit" form="calendar-entry-form" disabled={form.busy}>
          <Save aria-hidden="true" />
          {form.busy ? "Salvando…" : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  );
}
