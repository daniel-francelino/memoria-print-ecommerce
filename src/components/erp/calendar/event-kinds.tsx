import {
  CalendarClock,
  CalendarPlus,
  ClipboardList,
  ListChecks,
  PackageCheck,
  Tent,
  Truck,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { EventKind } from "@/lib/erp/calendar/types";

/** Colour, icon and name of each kind of event. The name always travels with the colour. */
export const eventKinds: Record<
  EventKind,
  {
    label: string;
    icon: LucideIcon;
    /** Soft colours: lists and the "to be confirmed" look. */
    className: string;
    /** Filled colours, like Google Calendar bars and blocks. */
    solid: string;
    /** Just the colour, for dots and the filter squares. */
    dot: string;
    group: FilterGroup;
  }
> = {
  [EventKind.OrderDue]: {
    label: "Entrega",
    icon: ClipboardList,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
    solid: "bg-terracota text-primary-foreground",
    dot: "bg-terracota",
    group: "orders",
  },
  [EventKind.OrderTask]: {
    label: "Tarefa da encomenda",
    icon: ListChecks,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
    solid: "bg-terracota text-primary-foreground",
    dot: "bg-terracota",
    group: "orders",
  },
  [EventKind.Fair]: {
    label: "Feira",
    icon: Tent,
    className: "border-azul/40 bg-azul/10 text-azul",
    solid: "bg-azul text-primary-foreground",
    dot: "bg-azul",
    group: "fairs",
  },
  [EventKind.FairSetup]: {
    label: "Montagem ou desmontagem",
    icon: Wrench,
    className: "border-azul/40 bg-azul/10 text-azul",
    solid: "bg-azul text-primary-foreground",
    dot: "bg-azul",
    group: "fairs",
  },
  [EventKind.FairDeadline]: {
    label: "Prazo de candidatura",
    icon: CalendarClock,
    className: "border-azul/40 bg-azul/10 text-azul",
    solid: "bg-azul text-primary-foreground",
    dot: "bg-azul",
    group: "fairs",
  },
  [EventKind.FairTask]: {
    label: "Preparação de feira",
    icon: ListChecks,
    className: "border-azul/40 bg-azul/10 text-azul",
    solid: "bg-azul text-primary-foreground",
    dot: "bg-azul",
    group: "fairs",
  },
  [EventKind.Installment]: {
    label: "Vencimento",
    icon: Wallet,
    className: "border-cacto/40 bg-cacto/10 text-cacto",
    solid: "bg-cacto text-primary-foreground",
    dot: "bg-cacto",
    group: "payments",
  },
  [EventKind.PurchaseArrival]: {
    label: "Chegada de material",
    icon: Truck,
    className: "border-amarelo/50 bg-amarelo/10 text-foreground",
    solid: "bg-amarelo text-foreground",
    dot: "bg-amarelo",
    group: "supply",
  },
  [EventKind.Appointment]: {
    label: "Compromisso",
    icon: CalendarPlus,
    className: "border-argila/40 bg-argila/10 text-argila",
    solid: "bg-argila text-primary-foreground",
    dot: "bg-argila",
    group: "appointments",
  },
};

export type FilterGroup = "orders" | "fairs" | "payments" | "supply" | "appointments";

export const filterGroups: { value: FilterGroup; label: string; icon: LucideIcon; dot: string }[] =
  [
    { value: "orders", label: "Encomendas", icon: ClipboardList, dot: "bg-terracota" },
    { value: "fairs", label: "Feiras", icon: Tent, dot: "bg-azul" },
    { value: "payments", label: "Vencimentos", icon: Wallet, dot: "bg-cacto" },
    { value: "supply", label: "Materiais", icon: PackageCheck, dot: "bg-amarelo" },
    { value: "appointments", label: "Compromissos", icon: CalendarPlus, dot: "bg-argila" },
  ];
