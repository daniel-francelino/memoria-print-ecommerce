import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, UserCheck, UserPlus, UserSearch, Users, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PhoneField } from "@/components/shared/admin/phone-field";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/shared/ui/tooltip";
import { Label } from "@/components/shared/ui/label";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  createCustomer,
  findCustomerMatches,
  searchCustomers,
} from "@/lib/erp/customers/customers.functions";
import { customerFormSchema } from "@/lib/erp/customers/schemas";
import { maskEmail } from "@/lib/shared/format";
import { DEFAULT_PHONE_COUNTRY, formatPhone, splitPhone } from "@/lib/shared/phone";
import type { CustomerMatch } from "@/lib/erp/customers/types";

import { DuplicateDialog } from "./duplicate-dialog";

export type PickedCustomer = { id: string; name: string };

/**
 * Chooses an existing customer or creates a quick one (name, email, phone) without leaving the
 * order being edited. Creating next to a similar contact asks before adding another record.
 */
export function CustomerPicker({
  value,
  onChange,
  disabled = false,
  error,
  optional = false,
}: {
  value: PickedCustomer | null;
  onChange: (customer: PickedCustomer | null) => void;
  disabled?: boolean;
  error?: string | undefined;
  /** Optional pickers (for example an anonymous sale) show no asterisk and allow removing the choice. */
  optional?: boolean;
}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState<string>(DEFAULT_PHONE_COUNTRY);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<CustomerMatch[] | null>(null);

  const { data, isFetching } = useQuery({
    queryKey: ["customer-picker", debounced],
    queryFn: () => searchCustomers({ data: { search: debounced || undefined } }),
    enabled: open,
  });

  const canCreate = can(auth, "customers.create");

  /** Opens the quick form; what was searched becomes the name (an email or phone goes to its field). */
  function startCreating(searched: string) {
    setFormError(null);
    if (searched.includes("@")) setEmail(searched);
    else if (/^[\d\s+()-]{6,}$/.test(searched)) {
      const found = splitPhone(searched);
      setPhone(found.phone);
      setPhoneCountry(found.country);
    } else setName(searched);
    setCreating(true);
  }

  function choose(customer: PickedCustomer) {
    onChange(customer);
    setOpen(false);
    setCreating(false);
    setSearch("");
  }

  async function create(duplicateReason?: string) {
    setFormError(null);
    const parsed = customerFormSchema.safeParse({ name, email, phone, phoneCountry });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
      return;
    }

    setBusy(true);
    const res = await createCustomer({
      data: { ...parsed.data, ...(duplicateReason ? { duplicateReason } : {}) },
    });
    setBusy(false);
    setMatches(null);

    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    toast.success("Cliente criado.");
    await queryClient.invalidateQueries({ queryKey: ["customers"] });
    choose({ id: res.id, name: parsed.data.name });
    setName("");
    setEmail("");
    setPhone("");
  }

  async function submitNew() {
    setFormError(null);
    const parsed = customerFormSchema.safeParse({ name, email, phone, phoneCountry });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
      return;
    }
    if (parsed.data.email || parsed.data.phone) {
      const found = await findCustomerMatches({
        data: {
          ...(parsed.data.email ? { email: parsed.data.email } : {}),
          ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
        },
      });
      if (found.ok && found.matches.length > 0) {
        setMatches(found.matches);
        return;
      }
    }
    await create();
  }

  return (
    <div className="space-y-1.5">
      <Label>
        Cliente
        {optional ? null : (
          <span aria-hidden className="ml-1 text-destructive">
            *
          </span>
        )}
      </Label>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="min-w-0 flex-1 truncate rounded-md border border-input bg-background px-3 py-2 text-sm"
          aria-invalid={error ? true : undefined}
        >
          {value ? (
            value.name
          ) : (
            <span className="text-muted-foreground">Nenhum cliente escolhido</span>
          )}
        </span>
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={disabled}
                aria-label={value ? "Alterar cliente" : "Escolher cliente"}
                onClick={() => setOpen(true)}
              >
                {value ? <Pencil aria-hidden="true" /> : <UserSearch aria-hidden="true" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{value ? "Alterar cliente" : "Escolher cliente"}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
        {optional && value ? (
          <Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>
            <X aria-hidden="true" />
            Remover
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="size-5 text-muted-foreground" aria-hidden="true" />
              {creating ? "Novo cliente" : "Escolher cliente"}
            </DialogTitle>
            <DialogDescription>
              {creating
                ? "Só o nome é obrigatório. Pode completar a ficha mais tarde."
                : "Pesquise por nome, email ou telefone."}
            </DialogDescription>
          </DialogHeader>

          {creating ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="quick-name">Nome</Label>
                <Input
                  id="quick-name"
                  value={name}
                  maxLength={120}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quick-email">Email</Label>
                <Input
                  id="quick-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(maskEmail(e.target.value))}
                />
              </div>
              <PhoneField
                id="quick-phone"
                label="Celular"
                value={phone}
                country={phoneCountry}
                onChange={(next) => {
                  setPhone(next.phone);
                  setPhoneCountry(next.country);
                }}
              />
              <FormError message={formError} />
            </div>
          ) : (
            <div className="space-y-3">
              <Input
                type="search"
                value={search}
                autoFocus
                placeholder="Pesquisar cliente"
                aria-label="Pesquisar cliente"
                maxLength={80}
                onChange={(event) => setSearch(event.target.value)}
              />
              <ul
                className={
                  isFetching
                    ? "max-h-64 space-y-1 overflow-y-auto opacity-70"
                    : "max-h-64 space-y-1 overflow-y-auto"
                }
              >
                {!data ? (
                  <li role="status" aria-busy="true" aria-label="Carregando clientes">
                    <ListSkeleton rows={3} height="h-14" />
                  </li>
                ) : null}
                {data?.ok && data.customers.length === 0 ? (
                  <li>
                    <EmptyState
                      icon={UserSearch}
                      title="Nenhum cliente encontrado"
                      description={
                        debounced
                          ? `Não encontramos ninguém para «${debounced}». Tente o nome completo, o email ou o telefone.`
                          : "Ainda não há clientes registrados."
                      }
                      action={
                        canCreate ? (
                          <Button type="button" onClick={() => startCreating(debounced)}>
                            <UserPlus aria-hidden="true" />
                            {debounced ? `Criar «${debounced}»` : "Novo cliente"}
                          </Button>
                        ) : undefined
                      }
                    />
                  </li>
                ) : null}
                {data?.ok
                  ? data.customers.map((customer) => (
                      <li key={customer.id}>
                        <button
                          type="button"
                          onClick={() => choose({ id: customer.id, name: customer.name })}
                          className="block w-full rounded-lg border border-border bg-card px-3 py-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="block font-medium text-foreground">{customer.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {[customer.email, formatPhone(customer.phone)]
                              .filter(Boolean)
                              .join(" · ") || "Sem contatos"}
                          </span>
                        </button>
                      </li>
                    ))
                  : null}
              </ul>
            </div>
          )}

          <DialogFooter className="gap-2">
            {creating ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setCreating(false)}
                >
                  <ArrowLeft aria-hidden="true" />
                  Voltar
                </Button>
                <Button type="button" disabled={busy} onClick={() => void submitNew()}>
                  <UserCheck aria-hidden="true" />
                  {busy ? "Criando…" : "Criar e usar"}
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  <X aria-hidden="true" />
                  Cancelar
                </Button>
                {canCreate ? (
                  <Button type="button" onClick={() => startCreating(debounced)}>
                    <UserPlus aria-hidden="true" />
                    Novo cliente
                  </Button>
                ) : null}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DuplicateDialog
        open={matches !== null}
        matches={matches ?? []}
        busy={busy}
        onCancel={() => setMatches(null)}
        onUseExisting={(match) => {
          setMatches(null);
          choose({ id: match.id, name: match.name });
        }}
        onCreateAnyway={(reason) => void create(reason)}
      />
    </div>
  );
}
