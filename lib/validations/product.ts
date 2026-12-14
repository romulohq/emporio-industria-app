import { z } from "zod";

export const productSchema = z.object({
  sector_id: z.string().uuid("Selecione um setor"),
  name: z.string().trim().min(2, "Informe o nome do produto"),
  sku: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined)),
  unit: z.string().trim().min(1, "Informe a unidade").default("und"),
  order_unit: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null)),
  pack_quantity: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(String(v).replace(",", "."));
      return Number.isFinite(n) && n > 0 ? n : null;
    }),
  cost_price: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((v, ctx) => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      const n = Number(String(v).trim().replace(",", "."));
      if (!Number.isFinite(n) || n < 0) {
        ctx.addIssue({ code: "custom", message: "Informe um preço de custo válido (zero ou mais)" });
        return z.NEVER;
      }
      return n;
    }),
  factory_unit_id: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v, ctx) => {
      if (v === null || v === undefined || v.trim() === "") return null;
      if (!z.string().uuid().safeParse(v).success) {
        ctx.addIssue({ code: "custom", message: "Fábrica inválida" });
        return z.NEVER;
      }
      return v;
    }),
  cook_chill: z.boolean().default(false),
  min_quantity: z.coerce.number().min(0, "Não pode ser negativo"),
  units_per_box: z.coerce.number().positive("Informe um valor maior que zero").default(1),
  current_quantity: z.coerce.number().min(0, "Não pode ser negativo").optional(),
  production_group: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
    }),
});

export type ProductInput = z.infer<typeof productSchema>;
