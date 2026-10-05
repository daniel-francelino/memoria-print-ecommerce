import { z } from "zod";

const email = z.string().trim().min(1, "Indique o seu email.").email("Email inválido.");

const password = z
  .string()
  .min(10, "A palavra-passe deve ter pelo menos 10 caracteres.")
  .max(72, "A palavra-passe deve ter no máximo 72 caracteres.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Indique a palavra-passe."),
});

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Indique o seu nome.").max(80, "Nome demasiado longo."),
    email,
    password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "As palavras-passe não coincidem.",
    path: ["confirmPassword"],
  });

export const recoverSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    message: "As palavras-passe não coincidem.",
    path: ["confirmPassword"],
  });

export const profileNameSchema = z.object({
  name: z.string().trim().min(2, "Indique o seu nome.").max(80, "Nome demasiado longo."),
});

export const setAccessSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum(["approved", "rejected", "suspended"]),
    role: z.enum(["admin", "operator"]).nullable().optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.status !== "approved" || !!v.role, {
    message: "Escolha o perfil antes de aprovar.",
    path: ["role"],
  });

export const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Dados inválidos.";
