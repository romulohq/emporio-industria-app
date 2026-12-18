import { z } from "zod";

const line = z
  .object({
    subproduct_id: z.string().uuid().nullable(),
    raw_material_id: z.string().uuid().nullable(),
    quantity: z.number().positive("Cada linha precisa de uma quantidade maior que zero.").max(1_000_000),
    unit: z.string().trim().min(1, "Informe a unidade de cada linha.").max(12),
  })
  .refine((l) => (l.subproduct_id !== null) !== (l.raw_material_id !== null), {
    message: "Cada linha precisa de uma marinada (subproduto) ou de uma matéria-prima.",
  });

export const saveFormulationSchema = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().trim().min(2, "Informe o nome da formulação.").max(80),
  base_unit: z.enum(["kg", "peça"]),
  base_raw_material_id: z.string().uuid().nullable(),
  notes: z
    .string()
    .trim()
    .max(500)
    .transform((v) => (v === "" ? null : v))
    .nullable(),
  items: z.array(line).min(1, "Adicione ao menos uma marinada ou ingrediente.").max(40),
});
