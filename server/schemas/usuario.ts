import { z } from "zod";

export const novoUsuarioSchema = z.object({
  name: z
    .string("Nome é obrigatório")
    .trim()
    .min(1, "Nome é obrigatório")
    .max(30, "Nome deve ter no máximo 30 caracteres"),
  email: z.email("Email inválido").max(254, "Email muito longo"),
  // bcrypt considera só os primeiros 72 bytes
  password: z
    .string("Senha é obrigatória")
    .min(8, "Senha deve ter ao menos 8 caracteres")
    .max(72, "Senha deve ter no máximo 72 caracteres"),
});

export const loginSchema = z.object({
  email: z.string("Email é obrigatório").min(1, "Email é obrigatório"),
  password: z.string("Senha é obrigatória").min(1, "Senha é obrigatória"),
});

export type NovoUsuario = z.output<typeof novoUsuarioSchema>;
export type Login = z.output<typeof loginSchema>;
