import * as React from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const styles = {
  error: { box: "border-destructive/30 bg-destructive/5 text-destructive", Icon: AlertCircle },
  success: { box: "border-success/30 bg-success/5 text-success", Icon: CheckCircle2 },
  warning: { box: "border-warning/40 bg-warning/5 text-warning", Icon: TriangleAlert },
  info: { box: "border-primary/25 bg-accent text-accent-foreground", Icon: Info },
};

export function Alert({
  variant = "info",
  title,
  children,
  className,
}: {
  variant?: keyof typeof styles;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const { box, Icon } = styles[variant];
  return (
    <div role={variant === "error" ? "alert" : "status"} className={cn("flex gap-3 rounded-lg border p-3 text-sm animate-fade-up", box, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-foreground/80">{children}</div>}
      </div>
    </div>
  );
}
