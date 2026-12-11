import { z } from "zod";

const email = z.string().trim().toLowerCase().min(1, "Informe seu e-mail.").email("E-mail inválido.");

export const passwordRule = z
  .string()
  .min(8, "A senha precisa ter pelo menos 8 caracteres.")
  .max(72, "A senha pode ter no máximo 72 caracteres.")
  .regex(/[A-Za-z]/, "Inclua pelo menos uma letra.")
  .regex(/[0-9]/, "Inclua pelo menos um número.");

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Informe sua senha."),
});

export const signUpSchema = z
  .object({
    fullName: z.string().trim().min(2, "Informe seu nome.").max(120),
    email,
    password: passwordRule,
    confirmPassword: z.string(),
    terms: z.literal("on", { errorMap: () => ({ message: "É preciso aceitar os termos para continuar." }) }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não conferem.",
  });

export const emailOnlySchema = z.object({ email });

export const newPasswordSchema = z
  .object({ password: passwordRule, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não conferem.",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe sua senha atual."),
    password: passwordRule,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas não conferem.",
  })
  .refine((d) => d.password !== d.currentPassword, {
    path: ["password"],
    message: "A nova senha deve ser diferente da atual.",
  });

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Informe seu nome.").max(120),
  companyName: z.string().trim().max(120).optional().default(""),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[\d\s()+-]*$/, "Use apenas números, espaços, parênteses, + e -.")
    .optional()
    .default(""),
});

export type FormState = {
  error?: string;
  code?: "email_not_confirmed";
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
};
