import type { CSSProperties } from "react";
import { PackageCheck, Printer, Search, type LucideIcon } from "lucide-react";
import { FadeIn } from "@/components/site/motion/fade-in";

export type StepItem = { title: string; text: string };

export type StepsTexts = { eyebrow: string; heading: string; items: StepItem[] };

const STEP_ICONS: LucideIcon[] = [Search, Printer, PackageCheck, PackageCheck];

const stepNumber = (index: number) => String(index + 1).padStart(2, "0");

export function StepsSection({ t }: { t: StepsTexts }) {
  const steps = t.items.filter((item) => item.title.trim());
  if (steps.length === 0) return null;
  return (
    <section className="border-t border-borda/70 px-6 py-16 lg:py-24">
      <div className="mx-auto max-w-6xl">
        <FadeIn className="text-center">
          {t.eyebrow ? (
            <p className="font-hand text-2xl text-terracota-escura">{t.eyebrow}</p>
          ) : null}
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-tinta sm:text-4xl">
            {t.heading}
          </h2>
        </FadeIn>
        <FadeIn delay={0.1}>
          <ol
            className="mt-12 grid gap-12 lg:mt-16 lg:gap-0 lg:grid-cols-[repeat(var(--steps),minmax(0,1fr))]"
            style={{ "--steps": steps.length } as CSSProperties}
          >
            {steps.map((step, index) => {
              const Icon = STEP_ICONS[index % STEP_ICONS.length] ?? Search;
              return (
                <li key={index} className="relative flex flex-col items-center px-4 text-center">
                  <span className="font-hand text-6xl leading-none text-terracota">
                    {stepNumber(index)}
                  </span>
                  {index < steps.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute left-[calc(50%+3rem)] top-8 hidden w-[calc(100%-6rem)] border-t border-dashed border-borda lg:block"
                    />
                  ) : null}
                  <Icon className="mt-5 size-9 text-tinta" strokeWidth={1.25} aria-hidden="true" />
                  <h3 className="mt-4 font-display text-xl font-semibold text-tinta">
                    {step.title}
                  </h3>
                  {step.text ? (
                    <p className="mt-2 max-w-xs text-base leading-relaxed text-tinta-suave">
                      {step.text}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </FadeIn>
      </div>
    </section>
  );
}
