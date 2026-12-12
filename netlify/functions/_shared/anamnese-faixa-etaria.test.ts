import { expect, it } from 'vitest';
import { faixaDaAnamnese } from './anamnese-nativa.ts';

it.each([
  ['2014-12-10', '2026-12-10T02:59:59Z', 'infantil'],
  ['2014-12-10', '2026-12-10T03:00:00Z', 'adolescente'],
  ['2008-12-10', '2026-12-10T02:59:59Z', 'adolescente'],
  ['2008-12-10', '2026-12-10T03:00:00Z', 'adulto'],
  ['', '2026-12-10T03:00:00Z', null],
  ['2026-12-11', '2026-12-10T03:00:00Z', null],
])('classifica %s no instante civil %s', (nascimento, instante, faixa) => {
  expect(faixaDaAnamnese(nascimento, new Date(instante))).toBe(faixa);
});
