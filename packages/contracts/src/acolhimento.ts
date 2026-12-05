import { z } from 'zod';
import { webpValido } from './retrato-webp.ts';

export const chaveFaixaTitulo = 'ffcm.acolhimento.faixa.titulo';
export const chaveFaixaTexto = 'ffcm.acolhimento.faixa.texto';
export const etapasAcolhimento = [1, 2, 3, 4, 5] as const;
export const chaveEtapa = (etapa: number, campo: 'titulo' | 'texto') =>
  `ffcm.acolhimento.etapa.${etapa}.${campo}`;

export const chaveMembroAcolhimento = /^ffcm\.acolhimento\.equipe\.[1-4]$/;
export const chaveTextoAcolhimento = /^ffcm\.acolhimento\.(faixa|etapa\.[1-5])\.(titulo|texto)$/;

export const limiteRetratoAcolhimento = 9_200;

export function textoProntoAcolhimento(texto: string) {
  return texto.trim().length > 0 && !/\[edilaine\s*:/i.test(texto);
}

const nomeOuFuncao = z.string().trim().min(1).max(100).refine(textoProntoAcolhimento);

// Entrada atômica no catálogo de configuração. O catálogo aceita até 50 itens de 200
// caracteres. A última parte contém o padding do base64, quando necessário.
export const membroAcolhimentoPublicadoSchema = z
  .tuple([
    z.literal('autorizacao_externa_confirmada'),
    nomeOuFuncao,
    nomeOuFuncao,
    z.string().regex(/^[1-4]$/),
  ])
  .rest(z.string().regex(/^[A-Za-z0-9+/=]{1,200}$/))
  .refine(([, , , , ...partes]) => {
    const foto = partes.join('');
    return foto.length <= limiteRetratoAcolhimento && webpValido(foto);
  });

export const membroAcolhimentoSchema = z.union([
  z.tuple([z.literal('retirado')]),
  membroAcolhimentoPublicadoSchema,
]);

export function dadosMembroAcolhimento([, nome, funcao, ordem, ...partes]: z.output<
  typeof membroAcolhimentoPublicadoSchema
>) {
  return { nome, funcao, ordem: Number(ordem), foto: partes.join('') };
}
