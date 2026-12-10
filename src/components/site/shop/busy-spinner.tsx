import { Loader2 } from "lucide-react";
import { shopButtonIconClass } from "@/components/site/shop/shop-styles";
import { cn } from "@/lib/shared/utils";

export function BusySpinner() {
  return (
    <Loader2
      className={cn(shopButtonIconClass, "animate-spin motion-reduce:animate-none")}
      aria-hidden
    />
  );
}
