import { z } from "zod";
import { AccountStatus } from "@/lib/shared/auth/types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const email = z.string().trim().min(1, "Indique o seu email.").email("Email inválido.");

const password = z
  .string()
  .min(10, "A senha deve ter pelo menos 10 caracteres.")
  .max(72, "A senha deve ter no máximo 72 caracteres.");

export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9._-]{3,30}$/,
    "O nome de usuário deve ter 3 a 30 caracteres: letras minúsculas, números, ponto, hífen ou sublinhado.",
  );

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Indique o email ou o nome de usuário."),
  password: z.string().min(1, "Indique a senha."),
});

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Indique o seu nome.").max(80, "Nome demasiado longo."),
    username,
    email,
    password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
  });

export const recoverSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
  });

export const profileNameSchema = z.object({
  name: z.string().trim().min(2, "Indique o seu nome.").max(80, "Nome demasiado longo."),
});

export const setAccessSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum([AccountStatus.Approved, AccountStatus.Rejected, AccountStatus.Suspended]),
    roleId: z.string().uuid().nullable().optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.status !== AccountStatus.Approved || !!v.roleId, {
    message: "Escolha o perfil antes de aprovar.",
    path: ["roleId"],
  });

export const listProfilesSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  status: z.enum(["all", "pending", "approved", "other"]),
});

const actionKey = z.string().regex(/^[a-z_]+\.[a-z_]+$/);

export const saveRoleSchema = z.object({
  id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2, "Indique o nome do perfil.").max(60, "Nome demasiado longo."),
  description: z.string().trim().max(200, "Descrição demasiado longa.").optional(),
  actions: z.array(actionKey).max(200),
});

export const deleteRoleSchema = z.object({ id: z.string().uuid() });

export const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Dados inválidos.";
