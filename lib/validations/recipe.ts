import { z } from "zod";

const line = z
  .object({
    name: z.string().trim().max(80).nullable(),
    subproduct_id: z.string().uuid().nullable(),
    raw_material_id: z.string().uuid().nullable().default(null),
    product_id: z.string().uuid().nullable().default(null),
    quantity: z.number().positive("A quantidade precisa ser maior que zero.").max(1_000_000),
    unit: z.string().trim().min(1, "Informe a unidade de cada ingrediente.").max(12),
  })
  .refine(
    (l) =>
      [l.raw_material_id !== null, l.subproduct_id !== null, l.product_id !== null, !!l.name && l.name.length > 0].filter(Boolean)
        .length === 1,
    { message: "Cada linha precisa de uma matéria-prima, de um subproduto ou de um produto." }
  );

export const saveRecipeSchema = z
  .object({
    product_id: z.string().uuid().nullable(),
    subproduct_id: z.string().uuid().nullable(),
    yield_quantity: z.number().positive().max(1_000_000).nullable(),
    yield_unit: z.string().trim().max(12),
    instructions: z.string().max(5000),
    items: z.array(line).max(60),
  })
  .refine((r) => (r.product_id === null) !== (r.subproduct_id === null), { message: "Receita sem dono." });

export const rawMaterialSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da matéria-prima.").max(80),
  unit: z.string().trim().min(1, "Informe a unidade.").max(12),
  code: z
    .string()
    .trim()
    .max(30)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null),
  category: z.enum(["geral", "hortifruti"]).default("geral"),
});

/** Cadastro novo: além dos dados, pode já entrar na lista de contagem e compras da Osório (setor da lista e estoque mínimo). */
export const createRawMaterialSchema = rawMaterialSchema.extend({
  osorio: z
    .object({
      group: z.string().trim().min(1, "Escolha o setor da lista.").max(60),
      min_quantity: z.number().min(0, "O estoque mínimo não pode ser negativo.").max(100_000_000),
    })
    .nullable()
    .default(null),
});

export const updateRawMaterialSchema = rawMaterialSchema.extend({ id: z.string().uuid() });

export const createSubproductSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do subproduto.").max(80),
  unit: z.string().trim().min(1).max(12),
});

export const renameSubproductSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2, "Informe o nome do subproduto.").max(80),
  unit: z.string().trim().min(1).max(12),
});
