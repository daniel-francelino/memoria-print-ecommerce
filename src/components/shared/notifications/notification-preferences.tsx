import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { FormError } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { parseLeadDays } from "@/lib/shared/notifications/format";
import { listPreferences, savePreferences } from "@/lib/shared/notifications/notifications.functions";
import { notificationsKey } from "@/lib/shared/notifications/use-notifications";
import { SectionCard } from "@/components/shared/admin/section-card";

type Draft = { enabled: boolean; leadDays: string };

/** «Avisos» section of the profile: turn kinds on/off and adjust lead times. */
export function NotificationPreferences() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: [...notificationsKey, "preferences"],
    queryFn: () => listPreferences(),
  });

  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data?.ok) return;
    setDrafts(
      Object.fromEntries(
        data.preferences.map((pref) => [
          pref.kind,
          {
            enabled: pref.enabled,
            leadDays: (pref.leadDays ?? pref.defaultLeadDays ?? []).join(", "),
          },
        ]),
      ),
    );
  }, [data]);

  if (!data) return null;
  if (!data.ok) return <FormError message={data.message} />;

  const patch = (kind: string, change: Partial<Draft>) => {
    setMessage(null);
    setDrafts((current) => ({
      ...current,
      [kind]: { enabled: true, leadDays: "", ...current[kind], ...change },
    }));
  };

  async function onSave() {
    if (!data?.ok) return;
    setMessage(null);

    const preferences = [];
    for (const pref of data.preferences) {
      const draft = drafts[pref.kind];
      if (!draft) continue;

      const leadDays = pref.schedulable ? parseLeadDays(draft.leadDays) : null;
      if (leadDays === undefined) {
        return setMessage({
          error: true,
          text: `Indique até 5 números de dias (0 a 60) em «${pref.title}», separados por vírgulas.`,
        });
      }
      preferences.push({ kind: pref.kind, enabled: draft.enabled, leadDays });
    }

    setBusy(true);
    const res = await savePreferences({ data: { preferences } });
    setBusy(false);

    if (!res.ok) return setMessage({ error: true, text: res.message });
    setMessage({ error: false, text: "Preferências salvas." });
    await queryClient.invalidateQueries({ queryKey: notificationsKey });
  }

  return (
    <SectionCard as="div" className="space-y-4">
      <div>
        <h2 className="font-medium text-foreground">Avisos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Escolha que avisos quer receber no backoffice.
        </p>
      </div>

      {data.preferences.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não há avisos configuráveis.</p>
      ) : (
        <ul className="space-y-4">
          {data.preferences.map((pref) => {
            const draft = drafts[pref.kind];
            return (
              <li key={pref.kind} className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor={`pref-${pref.kind}`} className="text-sm font-normal">
                    {pref.title}
                  </Label>
                  <Switch
                    id={`pref-${pref.kind}`}
                    checked={draft?.enabled ?? pref.enabled}
                    onCheckedChange={(enabled) => patch(pref.kind, { enabled })}
                  />
                </div>
                {pref.schedulable ? (
                  <div className="space-y-1">
                    <Label htmlFor={`lead-${pref.kind}`} className="text-xs text-muted-foreground">
                      Avisar com (dias de antecedência)
                    </Label>
                    <Input
                      id={`lead-${pref.kind}`}
                      value={draft?.leadDays ?? ""}
                      disabled={!(draft?.enabled ?? pref.enabled)}
                      placeholder="ex.: 3, 0"
                      className="max-w-40"
                      onChange={(e) => patch(pref.kind, { leadDays: e.target.value })}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {message ? (
        message.error ? (
          <FormError message={message.text} />
        ) : (
          <p className="text-sm text-cacto">{message.text}</p>
        )
      ) : null}
      {data.preferences.length > 0 ? (
        <Button onClick={onSave} loading={busy} loadingLabel="Salvando…">
          Salvar avisos
        </Button>
      ) : null}
    </SectionCard>
  );
}
