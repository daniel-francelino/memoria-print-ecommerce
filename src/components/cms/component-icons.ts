import {
  BookOpen,
  Brush,
  CalendarDays,
  CircleHelp,
  Flag,
  Heart,
  Image,
  Images,
  LayoutGrid,
  Layers,
  type LucideIcon,
  Mail,
  MessageCircle,
  Minus,
  PanelBottom,
  PanelTop,
  PenLine,
  Phone,
  Quote,
  Route,
  Sparkles,
  Store,
  Type,
  Puzzle,
} from "lucide-react";

import { COMPONENT_CATEGORIES, type ComponentCategory } from "@/lib/site/blocks";

/** The icon of each component, for pickers, lists and the library. */
const ICONS: Record<string, LucideIcon> = {
  hero: Sparkles,
  manifesto: Quote,
  paths: Route,
  collections: Layers,
  custom: Brush,
  markets: Store,
  values: Heart,
  story: BookOpen,
  quote: Quote,
  finalCta: Flag,
  catalogHeader: LayoutGrid,
  catalogCustom: MessageCircle,
  textSection: Type,
  richText: PenLine,
  imageText: Image,
  gallery: Images,
  cardsGrid: LayoutGrid,
  invite: Mail,
  contactBlock: Phone,
  faq: CircleHelp,
  fairs: CalendarDays,
  divider: Minus,
  "header.standard": PanelTop,
  "header.minimal": PanelTop,
  "header.none": PanelTop,
  "footer.columns": PanelBottom,
  "footer.minimal": PanelBottom,
};

export const componentIcon = (type: string): LucideIcon => ICONS[type] ?? Puzzle;

export const categoryLabel = (category: ComponentCategory) => COMPONENT_CATEGORIES[category];
