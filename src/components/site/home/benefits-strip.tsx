import {
  Headset,
  Leaf,
  PackageCheck,
  Printer,
  ShieldCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { FadeIn } from "@/components/site/motion/fade-in";
import { BenefitIcon } from "@/lib/shared/content/benefit-icons";

export type BenefitItem = { icon: string; title: string; text: string };

const ICONS: Record<BenefitIcon, LucideIcon> = {
  [BenefitIcon.Truck]: Truck,
  [BenefitIcon.PackageCheck]: PackageCheck,
  [BenefitIcon.Leaf]: Leaf,
  [BenefitIcon.ShieldCheck]: ShieldCheck,
  [BenefitIcon.Headset]: Headset,
  [BenefitIcon.Printer]: Printer,
};

const iconOf = (value: string): LucideIcon => ICONS[value as BenefitIcon] ?? Truck;

export function BenefitsStrip({ items }: { items: BenefitItem[] }) {
  const visible = items.filter((item) => item.title.trim());
  if (visible.length === 0) return null;
  return (
    <section className="border-b border-borda px-6 py-8 sm:py-10">
      <FadeIn>
        <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
          {visible.map((item, index) => {
            const Icon = iconOf(item.icon);
            return (
              <li key={index} className="flex flex-col items-center text-center">
                <Icon className="size-8 text-tinta" strokeWidth={1.25} aria-hidden="true" />
                <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-tinta sm:text-sm">
                  {item.title}
                </p>
                {item.text ? (
                  <p className="mt-1 max-w-[16rem] text-xs leading-relaxed text-tinta-suave sm:text-sm">
                    {item.text}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </FadeIn>
    </section>
  );
}
