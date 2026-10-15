import { LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Field } from "@/components/shared/admin/auth-shell";
import { WhatsAppIcon } from "@/components/shared/icons/whatsapp-icon";
import { Button } from "@/components/shared/ui/button";
import { whatsappUrl } from "@/lib/shared/contact";
import { unlockOrderPortal } from "@/lib/erp/orders/portal.functions";
import { SectionCard } from "@/components/shared/admin/section-card";

/**
 * The password of the order, asked once per browser: the link alone does not open it, because the page
 * has a conversation and decisions and nobody else should be able to speak for the customer.
 */
export function PortalPasswordGate({
  token,
  locked,
  onUnlocked,
}: {
  token: string;
  /** Too many wrong tries: the link is paused for a while. */
  locked: boolean;
  onUnlocked: () => Promise<unknown>;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    locked ? "Muitas tentativas. Tente de novo em 15 minutos." : null,
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || password.trim() === "") return;
    setBusy(true);
    setError(null);
    try {
      const result = await unlockOrderPortal({ data: { token, password } });
      if (result?.state === "ok") {
        await onUnlocked();
        return;
      }
      setError(
        result?.state === "wrong"
          ? "Senha incorreta. Confira e tente de novo."
          : result?.state === "locked"
            ? "Muitas tentativas. Tente de novo em 15 minutos."
            : result?.state === "unavailable"
              ? "Este link não está mais disponível."
              : "Não foi possível verificar a senha. Tente de novo.",
      );
    } catch {
      setError("Não foi possível verificar a senha. Verifique sua conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      padding="lg"
      as="form"
      className="mx-auto max-w-sm space-y-4"
      onSubmit={(event) => void submit(event)}
    >
      <div className="flex items-center gap-2">
        <LockKeyhole className="size-5 text-primary" aria-hidden="true" />
        <h1 className="heading-section text-foreground">Acompanhe o seu pedido</h1>
      </div>
      <p className="text-sm text-muted-foreground">
        Digite a senha que a Memoria Print enviou junto com o link. Ela protege a sua conversa e as
        suas decisões.
      </p>
      <Field
        id="portal-password"
        label="Senha"
        autoComplete="off"
        autoCapitalize="characters"
        autoFocus
        maxLength={40}
        error={error ?? undefined}
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Button
        type="submit"
        className="w-full"
        disabled={busy || password.trim() === ""}
        loading={busy}
      >
        Abrir meu pedido
      </Button>
      <Button asChild variant="ghost" className="w-full">
        <a
          href={whatsappUrl("Olá! Preciso da senha do meu pedido.")}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsAppIcon className="size-4" />
          Não tenho a senha
        </a>
      </Button>
    </SectionCard>
  );
}
