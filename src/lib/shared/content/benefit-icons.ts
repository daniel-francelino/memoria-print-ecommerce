export const BenefitIcon = {
  Truck: "truck",
  PackageCheck: "package-check",
  Leaf: "leaf",
  ShieldCheck: "shield-check",
  Headset: "headset",
  Printer: "printer",
} as const;
export type BenefitIcon = (typeof BenefitIcon)[keyof typeof BenefitIcon];

export const BENEFIT_ICON_OPTIONS: readonly { value: BenefitIcon; label: string }[] = [
  { value: BenefitIcon.Truck, label: "Camião" },
  { value: BenefitIcon.PackageCheck, label: "Caixa" },
  { value: BenefitIcon.Leaf, label: "Folha" },
  { value: BenefitIcon.ShieldCheck, label: "Escudo" },
  { value: BenefitIcon.Headset, label: "Auscultador" },
  { value: BenefitIcon.Printer, label: "Impressora" },
];
