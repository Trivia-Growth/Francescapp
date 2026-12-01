import { config } from 'zod/v4';

/* No build da Web, `import … from 'zod'` resolve para este módulo (alias em `vite.config.ts`).
 *
 * A CSP de `index.html` exige Trusted Types para script (`require-trusted-types-for 'script'`).
 * Ao montar cada `z.object()`, o Zod sonda se pode compilar validadores com `new Function("")`.
 * A CSP recusa, o Zod captura e segue no modo interpretado, mas o navegador registra a
 * violação "This document requires 'TrustedScript' assignment" (produção, 01/12/2026). Com
 * `jitless`, o Zod nem sonda: o modo de validação é o mesmo de antes, sem a violação.
 *
 * Por que alias, e não um import no ponto de entrada: os contratos vão para um chunk
 * compartilhado que roda inteiro antes do corpo da entrada, então a configuração chegaria
 * tarde. Como todo contrato depende deste módulo, a ordem do ESM garante que ele roda primeiro.
 * Afrouxar a CSP não é alternativa: a diretiva fica como está. */
config({ jitless: true });

export * from 'zod/v4';
export { default } from 'zod/v4';
