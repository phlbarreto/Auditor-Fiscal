import { z } from "zod";

// Valor de célula do Excel: texto, número ou vazio
const valorCelula = z.union([z.string().max(200), z.number()]).nullish();

export const MAX_PRODUTOS_VALIDACAO = 5000;

export const validarNcmSchema = z.object({
  produtos: z
    .array(z.object({ ncm: valorCelula }))
    .min(1, "Informe ao menos um produto")
    .max(
      MAX_PRODUTOS_VALIDACAO,
      `Envie no máximo ${MAX_PRODUTOS_VALIDACAO} produtos por vez`,
    ),
});

export const referenciasSchema = z.object({
  produtos: z
    .array(
      z.object({
        nome: z.string().max(300).nullish().transform((v) => v ?? ""),
        ref: valorCelula.transform((v) => (v === null || v === undefined ? null : String(v))),
      }),
    )
    .min(1, "Informe ao menos um produto")
    .max(
      MAX_PRODUTOS_VALIDACAO,
      `Envie no máximo ${MAX_PRODUTOS_VALIDACAO} produtos por vez`,
    ),
});

export const codigoNcmSchema = z
  .string()
  .regex(/^\d{8}$/, "Informe o NCM com 8 dígitos");
