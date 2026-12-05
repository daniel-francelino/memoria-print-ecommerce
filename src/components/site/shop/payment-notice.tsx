import { Info } from "lucide-react";
import type { ReactNode } from "react";

export function PaymentNotice({
  title,
  lead,
  note,
  children,
}: {
  title: string;
  lead: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-md border border-borda bg-areia-clara p-5">
      <div className="flex items-start gap-3">
        <Info className="mt-1 size-5 shrink-0 text-azul" aria-hidden />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl text-tinta">{title}</h1>
          <p role="status" className="text-tinta">
            {lead}
          </p>
          {note ? <p className="text-sm text-tinta-suave">{note}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}
