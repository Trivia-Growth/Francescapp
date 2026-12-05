import { expect, it } from 'vitest';
import { codigosErro } from '../packages/contracts/src/erros.js';
import { FalhaApi } from './api.js';
import { mensagemFalhaFamilia } from './tom-familia.js';

/* FR-113: a família nunca lê código, sigla nem a palavra "erro", seja qual for o código que o
 * servidor devolva — inclusive um código novo que este arquivo ainda não conhece. */
const PROIBIDAS = /erro|inválid|negad|operação|recurso|requisição|sessão inválida/i;

it('traduz todo código de erro público para frase acolhedora, sem vocabulário técnico', () => {
  for (const codigo of [...codigosErro, 'codigo_futuro', 'constructor', '__proto__']) {
    const mensagem = mensagemFalhaFamilia(new FalhaApi(codigo, 500));
    expect(mensagem, codigo).not.toMatch(PROIBIDAS);
    expect(mensagem.length, codigo).toBeGreaterThan(20);
    expect(mensagem, codigo).toMatch(/[.]$/);
  }
  expect(mensagemFalhaFamilia(new Error('falha de rede'))).not.toMatch(PROIBIDAS);
});
