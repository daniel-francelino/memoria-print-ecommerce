import { Lock } from "lucide-react";
import { useState } from "react";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { formatDateTime } from "@/lib/shared/format";
import { addSupportNote } from "@/lib/site/support/support-admin.functions";
import type { SupportAdminTicket } from "@/lib/site/support/support-admin-types";
import { SUPPORT_NOTE_MAX } from "@/lib/site/support/support-types";
import { SupportText } from "./support-texts";
import { useSupportAction } from "./use-support-action";

const NOTE_ROWS = 3;

export function SupportNotesPanel({
  number,
  notes,
  canWrite,
}: {
  number: number;
  notes: SupportAdminTicket["notes"];
  canWrite: boolean;
}) {
  const { busy, run } = useSupportAction();
  const [body, setBody] = useState("");
  const [saved, setSaved] = useState(false);
  const ready = body.trim().length > 0;

  async function submit() {
    if (!ready) return;
    const done = await run(
      () => addSupportNote({ data: { number, body } }),
      SupportText.NotesSaved,
    );
    if (done) {
      setSaved(true);
      setBody("");
    }
  }

  return (
    <section
      aria-labelledby="support-notes-title"
      className="space-y-3 rounded-2xl border-2 border-dashed border-amarelo/70 bg-amarelo/10 p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Lock className="size-5 text-foreground" aria-hidden="true" />
        <h2 id="support-notes-title" className="heading-card text-foreground">
          {SupportText.NotesTitle}
        </h2>
        <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs font-medium text-background">
          {SupportText.NotesBadge}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">{SupportText.NotesDescription}</p>

      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{SupportText.NotesEmpty}</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((note) => (
            <li key={note.id} className="rounded-lg border border-amarelo/50 bg-background p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {note.authorName ?? SupportText.UnknownStaff}
                </span>
                <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
              </div>
              {note.redacted ? (
                <p className="mt-1 text-sm italic text-muted-foreground">{SupportText.Redacted}</p>
              ) : (
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
                  {note.body}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {canWrite ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <TextAreaField
            id="support-note"
            label={SupportText.NotesLabel}
            value={body}
            onValueChange={(value) => {
              setSaved(false);
              setBody(value);
            }}
            maxLength={SUPPORT_NOTE_MAX}
            rows={NOTE_ROWS}
            readOnly={busy}
          />
          <Button
            type="submit"
            variant="outline"
            loading={busy}
            disabled={!ready}
            aria-describedby="support-note-status"
          >
            {SupportText.NotesAdd}
          </Button>
          <p id="support-note-status" role="status" className="text-sm text-muted-foreground">
            {saved ? SupportText.NotesSaved : ready ? "" : SupportText.NotesEmptyReason}
          </p>
        </form>
      ) : null}
    </section>
  );
}
