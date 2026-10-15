import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import type { SaleChannel } from "@/hooks/erp/sales/use-sale-channel";
import type { ChannelOption } from "@/lib/erp/sales/types";
import { SectionCard } from "@/components/shared/admin/section-card";

/**
 * Where the sale happens. Inside a fair edition only what is on the stand can be sold and the sale
 * is attached to it; otherwise the channel is chosen (with the fair name when it is a fair).
 */
export function SaleChannelCard({
  channels,
  channel,
  fairContext,
}: {
  channels: ChannelOption[];
  channel: SaleChannel;
  fairContext: { id: string; name: string } | undefined;
}) {
  if (fairContext) {
    return (
      <SectionCard padding="sm" as="p" className="text-sm text-foreground"
        role="status">
        Venda na feira <strong>{fairContext.name}</strong>. Só se vende o que está na banca; para
        mais estoque registre um reforço na ficha da feira.
      </SectionCard>
    );
  }

  return (
    <SectionCard padding="sm" as="div" className="grid gap-3 sm:grid-cols-2">
      <SelectField
        id="sale-channel"
        label="Canal"
        value={channel.channel}
        onValueChange={channel.setChannel}
        options={channels.map((item) => ({ value: item.key, label: item.name }))}
      />
      {channel.needsFair || channel.fair ? (
        <TextField
          id="sale-fair"
          label={channel.needsFair ? "Feira" : "Referência do canal"}
          value={channel.fair}
          onValueChange={channel.setFair}
          maxLength={120}
          placeholder={channel.needsFair ? "Nome da feira" : "Opcional"}
        />
      ) : null}
    </SectionCard>
  );
}
