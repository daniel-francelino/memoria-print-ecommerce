import { Link } from "@tanstack/react-router";
import { ArrowLeft, UserPlus, Users } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import { Textarea } from "@/components/shared/ui/textarea";
import { customerStatusLabels, type CustomerMatch } from "@/lib/erp/customers/types";
import { PlacedVia } from "@/lib/erp/purchases/types";

/**
 * Shown when a new customer shares the email or the phone of existing ones. Nothing is merged:
 * the person either uses an existing record or creates another one, saying why (relatives may
 * share a contact).
 */
export function DuplicateDialog({
  matches,
  open,
  busy,
  onCancel,
  onUseExisting,
  onCreateAnyway,
}: {
  matches: CustomerMatch[];
  open: boolean;
  busy: boolean;
  onCancel: () => void;
  onUseExisting?: (match: CustomerMatch) => void;
  onCreateAnyway: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const valid = reason.trim().length >= 3;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-5 text-muted-foreground" aria-hidden="true" />
            Já existe alguém com este contato
          </DialogTitle>
          <DialogDescription>
            Confirme se é a mesma pessoa. Não juntamos fichas automaticamente.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-2">
          {matches.map((match) => (
            <li
              key={match.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">{match.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {[match.email, match.phone].filter(Boolean).join(" · ")} · mesmo{" "}
                  {match.matchedBy === PlacedVia.Email ? "email" : "celular"} ·{" "}
                  {customerStatusLabels[match.status]}
                </span>
              </span>
              {onUseExisting ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onUseExisting(match)}
                >
                  Usar este
                </Button>
              ) : (
                <Button asChild variant="outline" size="sm">
                  <Link to="/admin/customers/$customerId" params={{ customerId: match.id }}>
                    Abrir
                  </Link>
                </Button>
              )}
            </li>
          ))}
        </ul>

        <div className="space-y-1.5">
          <Label htmlFor="duplicate-reason">Motivo para criar outra ficha</Label>
          <Textarea
            id="duplicate-reason"
            value={reason}
            maxLength={300}
            rows={2}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Por exemplo: a filha compartilha o celular da mãe"
          />
          <p className="text-xs text-muted-foreground">Obrigatório para criar mesmo assim.</p>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button
            type="button"
            disabled={busy || !valid}
            onClick={() => onCreateAnyway(reason.trim())} loading={busy} loadingLabel="Criando…">
            <UserPlus aria-hidden="true" />
            Criar mesmo assim
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
