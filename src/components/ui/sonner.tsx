import { Toaster as Sonner } from "sonner";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      icons={{
        success: <CircleCheck className="size-4 text-cacto" aria-hidden="true" />,
        error: <CircleAlert className="size-4 text-terracotta" aria-hidden="true" />,
        info: <Info className="size-4 text-azul" aria-hidden="true" />,
        warning: <TriangleAlert className="size-4 text-argila" aria-hidden="true" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
          success: "group-[.toast]:border-cacto/50",
          error: "group-[.toast]:border-terracotta/50",
          info: "group-[.toast]:border-azul/50",
          warning: "group-[.toast]:border-argila/50",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
