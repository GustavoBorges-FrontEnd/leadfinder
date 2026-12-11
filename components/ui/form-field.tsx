"use client";

import * as React from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  error?: string[] | string;
  hint?: string;
  action?: React.ReactNode;
};

/** Campo de formulário com label, mensagem de erro acessível e dica opcional. */
export function FormField({ label, name, error, hint, action, className, type, ...props }: FieldProps) {
  const id = props.id ?? name;
  const message = Array.isArray(error) ? error[0] : error;
  const [visible, setVisible] = React.useState(false);
  const isPassword = type === "password";

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {action}
      </div>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={isPassword && visible ? "text" : type}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={isPassword ? "pr-10" : undefined}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
      </div>
      {message ? (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive animate-fade-up">
          {message}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Botão de envio que mostra carregamento enquanto a Server Action roda. */
export function SubmitButton({ children, pendingText, className, ...props }: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} className={className} {...props}>
      {pending && <Loader2 className="animate-spin" />}
      {pending ? pendingText ?? "Aguarde..." : children}
    </Button>
  );
}
