import {
  ArrowLeft,
  Clock,
  MessageSquareText,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { TextAreaField, TextField } from "@/components/shared/admin/form-fields";
import { IconButton } from "@/components/shared/admin/icon-button";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import {
  deleteChatTemplate,
  saveChatTemplate,
  sendOrderChatMessage,
  setChatServiceHours,
} from "@/lib/erp/orders/chat.functions";
import { CHAT_MAX_LENGTH, type ChatTemplate } from "@/lib/erp/orders/chat-types";

/** Manages the ready answers: list, add, edit and delete. They are the same for the whole team. */
export function TemplatesDialog({
  open,
  templates,
  onClose,
  onChanged,
}: {
  open: boolean;
  templates: ChatTemplate[];
  onClose: () => void;
  onChanged: () => Promise<unknown>;
}) {
  // `null` is the list; `{}` a new answer; a template is the one being edited.
  const [editing, setEditing] = useState<{ template?: ChatTemplate } | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setEditing(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        {editing ? (
          <TemplateForm
            key={editing.template?.id ?? "new"}
            template={editing.template}
            onBack={() => setEditing(null)}
            onSaved={async () => {
              await onChanged();
              setEditing(null);
            }}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <MessageSquareText className="size-5 text-muted-foreground" aria-hidden="true" />
                Respostas prontas
              </DialogTitle>
              <DialogDescription>
                Textos que a equipe reaproveita. Ao escolher um, ele só entra na caixa: você revisa
                e envia. Use {"{cliente}"}, {"{numero}"} e {"{prazo}"} para preencher os dados da
                encomenda.
              </DialogDescription>
            </DialogHeader>

            {templates.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Nenhuma resposta pronta ainda.
              </p>
            ) : (
              <ul className="space-y-2">
                {templates.map((template) => (
                  <li
                    key={template.id}
                    className="flex items-start gap-2 rounded-xl border border-border bg-background p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">{template.title}</p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{template.body}</p>
                    </div>
                    <IconButton
                      label="Editar"
                      icon={Pencil}
                      onClick={() => setEditing({ template })}
                    />
                    <IconButton
                      label="Apagar"
                      icon={Trash2}
                      destructive
                      onClick={async () => {
                        const result = await deleteChatTemplate({ data: { id: template.id } });
                        if (!result.ok) {
                          toast.error(result.message);
                          return;
                        }
                        await onChanged();
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}

            <DialogFooter className="sm:justify-between">
              <Button type="button" variant="outline" onClick={onClose}>
                <ArrowLeft aria-hidden="true" />
                Voltar
              </Button>
              <Button type="button" onClick={() => setEditing({})}>
                <Plus aria-hidden="true" />
                Nova resposta
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TemplateForm({
  template,
  onBack,
  onSaved,
}: {
  template: ChatTemplate | undefined;
  onBack: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [title, setTitle] = useState(template?.title ?? "");
  const [text, setText] = useState(template?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; body?: string; form?: string }>({});

  async function save() {
    if (busy) return;
    const next: typeof errors = {};
    if (!title.trim()) next.title = "Dê um título.";
    if (!text.trim()) next.body = "Escreva o texto.";
    setErrors(next);
    if (next.title || next.body) return;

    setBusy(true);
    try {
      const result = await saveChatTemplate({
        data: { ...(template ? { id: template.id } : {}), title, body: text },
      });
      if (!result.ok) {
        setErrors({ form: result.message });
        return;
      }
      toast.success("Resposta salva.");
      await onSaved();
    } catch {
      setErrors({ form: "Não foi possível salvar. Tente de novo." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{template ? "Editar resposta" : "Nova resposta"}</DialogTitle>
        <DialogDescription>
          Use {"{cliente}"}, {"{numero}"} e {"{prazo}"} onde quiser os dados da encomenda.
        </DialogDescription>
      </DialogHeader>
      <form
        id="template-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <TextField
          id="template-title"
          label="Título"
          required
          maxLength={60}
          value={title}
          disabled={busy}
          error={errors.title}
          onValueChange={setTitle}
        />
        <TextAreaField
          id="template-body"
          label="Texto"
          value={text}
          maxLength={CHAT_MAX_LENGTH}
          rows={5}
          disabled={busy}
          onValueChange={setText}
        />
        {errors.body ? <p className="text-xs text-destructive">{errors.body}</p> : null}
        {errors.form ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.form}
          </p>
        ) : null}
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="submit" form="template-form" disabled={busy}>
          {busy ? "Salvando…" : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** The text under the message box of the tracking page: when the team answers. */
export function ServiceHoursDialog({
  open,
  current,
  onClose,
  onSaved,
}: {
  open: boolean;
  current: string;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {open ? <HoursForm current={current} onClose={onClose} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function HoursForm({
  current,
  onClose,
  onSaved,
}: {
  current: string;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [text, setText] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    if (!text.trim()) {
      setError("Escreva o horário.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await setChatServiceHours({ data: { text } });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Horário salvo.");
      await onSaved();
      onClose();
    } catch {
      setError("Não foi possível salvar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Clock className="size-5 text-muted-foreground" aria-hidden="true" />
          Horário de atendimento
        </DialogTitle>
        <DialogDescription>
          Aparece embaixo da caixa de mensagem na página do cliente. Fora do horário a mensagem é
          enviada do mesmo jeito.
        </DialogDescription>
      </DialogHeader>
      <form
        id="hours-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <TextAreaField
          id="service-hours"
          label="Texto para o cliente"
          value={text}
          maxLength={300}
          rows={3}
          disabled={busy}
          onValueChange={setText}
        />
        {error ? (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="submit" form="hours-form" disabled={busy}>
          {busy ? "Salvando…" : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * A note only the team sees. It has its own window, with its own confirmation, so a note can never be
 * sent to the customer by distraction: what is typed in the box of the conversation always goes to them.
 */
export function InternalNoteDialog({
  open,
  orderId,
  onClose,
  onSaved,
}: {
  open: boolean;
  orderId: string;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {open ? <NoteForm orderId={orderId} onClose={onClose} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    if (!text.trim()) {
      setError("Escreva a nota.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await sendOrderChatMessage({
        data: { orderId, kind: "internal_note", body: text },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Nota salva. O cliente não vê.");
      await onSaved();
      onClose();
    } catch {
      setError("Não foi possível salvar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <StickyNote className="size-5 text-muted-foreground" aria-hidden="true" />
          Nota interna
        </DialogTitle>
        <DialogDescription>
          Fica só para a equipe, no meio da conversa, em amarelo. O cliente nunca vê.
        </DialogDescription>
      </DialogHeader>
      <form
        id="note-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <TextAreaField
          id="internal-note"
          label="Nota"
          value={text}
          maxLength={CHAT_MAX_LENGTH}
          rows={5}
          disabled={busy}
          error={error ?? undefined}
          onValueChange={setText}
        />
      </form>
      <DialogFooter className="sm:justify-between">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="submit" form="note-form" disabled={busy}>
          <StickyNote aria-hidden="true" />
          {busy ? "Salvando…" : "Salvar nota"}
        </Button>
      </DialogFooter>
    </>
  );
}
