import { z } from "zod";

export const MAX_NOTAS_POR_ENVIO = 100;

// Campos livres são cortados no tamanho da coluna: um fornecedor fora do
// padrão não deve derrubar o lote inteiro
const texto = (max: number) => z.string().trim().transform((s) => s.slice(0, max));
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .nullish()
    .transform((s) => (s ? s.slice(0, max) : null));
const digitos = (min: number, max: number, campo: string) =>
  z.string().regex(new RegExp(`^\\d{${min},${max}}$`), `${campo} inválido`);

const itemSchema = z.object({
  nItem: z.number().int().min(1).max(990),
  codigo: texto(60),
  gtin: digitos(8, 14, "EAN").nullish().transform((v) => v ?? null),
  gtinTrib: digitos(8, 14, "EAN tributável").nullish().transform((v) => v ?? null),
  descricao: texto(255),
  ncm: digitos(2, 8, "NCM"),
  cest: digitos(7, 7, "CEST").nullish().transform((v) => v ?? null),
  extipi: opcional(3),
  cfop: digitos(4, 4, "CFOP"),
  unidade: opcional(6),
  origem: opcional(1),
  cstIcms: opcional(3),
  cstIbsCbs: digitos(3, 3, "CST do IBS/CBS").nullish().transform((v) => v ?? null),
  cClassTrib: digitos(6, 6, "cClassTrib").nullish().transform((v) => v ?? null),
});

const notaSchema = z.object({
  chave: digitos(44, 44, "Chave de acesso"),
  serie: z.number().int().min(0),
  numero: z.number().int().min(0),
  emissao: z.iso.datetime({ offset: true }).or(z.iso.date()),
  tipo: z.union([z.literal(0), z.literal(1)]),
  emitente: z.object({
    documento: digitos(11, 14, "CNPJ/CPF do emitente"),
    nome: texto(255),
    uf: opcional(2),
  }),
  destinatario: z.object({
    documento: opcional(20),
    nome: opcional(255),
    uf: opcional(2),
  }),
  itens: z.array(itemSchema).min(1).max(990),
});

export type NotaValidada = z.infer<typeof notaSchema>;

export const importarNfeSchema = z.object({
  notas: z
    .array(notaSchema)
    .min(1, "Envie ao menos uma nota")
    .max(MAX_NOTAS_POR_ENVIO, `Envie no máximo ${MAX_NOTAS_POR_ENVIO} notas por vez`),
});
