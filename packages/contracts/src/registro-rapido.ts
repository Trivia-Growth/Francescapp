import { z } from 'zod';

export const chaveModelosRegistro = 'ffcm.registro.modelos';

export const modeloRegistroSchema = z
  .object({
    tipo: z.string().trim().min(1).max(100),
    area: z.string().trim().min(1).max(120),
    orientacao: z.string().trim().min(1).max(200),
  })
  .strict();

export type ModeloRegistro = z.infer<typeof modeloRegistroSchema>;

export function modelosDoCatalogo(
  linhas: readonly string[],
  areas: readonly string[],
): ModeloRegistro[] {
  const modelos = new Map<string, ModeloRegistro>();
  for (const linha of linhas) {
    const partes = linha.split('|');
    if (partes.length !== 3) continue;
    const [tipo, area, orientacao] = partes;
    const modelo = modeloRegistroSchema.safeParse({ tipo, area, orientacao });
    if (modelo.success && (areas.length === 0 || areas.includes(modelo.data.area)))
      modelos.set(modelo.data.tipo, modelo.data);
  }
  return [...modelos.values()];
}
