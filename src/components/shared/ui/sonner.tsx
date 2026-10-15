import { Toaster as Sonner } from "sonner";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { CSSProperties } from "react";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      richColors
      style={
        {
          "--success-bg": "var(--cacto)",
          "--success-border": "var(--cacto)",
          "--success-text": "var(--areia-clara)",
          "--error-bg": "var(--terracota)",
          "--error-border": "var(--terracota)",
          "--error-text": "var(--areia-clara)",
          "--info-bg": "var(--azul)",
          "--info-border": "var(--azul)",
          "--info-text": "var(--areia-clara)",
          "--warning-bg": "var(--argila)",
          "--warning-border": "var(--argila)",
          "--warning-text": "var(--areia-clara)",
        } as CSSProperties
      }
      icons={{
        success: <CircleCheck className="size-4 text-areia-clara" aria-hidden="true" />,
        error: <CircleAlert className="size-4 text-areia-clara" aria-hidden="true" />,
        info: <Info className="size-4 text-areia-clara" aria-hidden="true" />,
        warning: <TriangleAlert className="size-4 text-areia-clara" aria-hidden="true" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-inherit",
          actionButton: "group-[.toast]:bg-areia-clara group-[.toast]:text-tinta",
          cancelButton: "group-[.toast]:bg-areia-clara group-[.toast]:text-tinta",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
