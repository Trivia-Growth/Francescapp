// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { criarErroPublico } from '../packages/contracts/src/comum.js';
import { envelope } from './fixtures/comum.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from './fixtures/sessao.js';
import { montarCascaParaTeste } from './teste-casca.js';

const paciente = PACIENTE_IDS[1];
const caminhoCaso = `/api/pacientes/${paciente}`;
const tituloEditor = 'Registrar evolução profissional';
// Montar a casca é assíncrono e custa mais sob carga de CPU (VM compartilhada, CI): os limites
// padrão (1 s por espera, 5 s por teste) derrubavam o teste sem defeito do produto.
const ESPERA = { timeout: 15_000 };

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

it.each([
  { entrada: 'Diário comum', atalho: false, negado: false },
  { entrada: 'Diário comum com audiência recusada', atalho: false, negado: true },
  { entrada: 'atalho de escrita', atalho: true, negado: false },
  { entrada: 'atalho de escrita com audiência recusada', atalho: true, negado: true },
])(
  'distingue a espera pelo catálogo no $entrada',
  async ({ atalho, negado }) => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-tecnica', sessaoAdministrador.session_id);
    window.history.replaceState(
      null,
      '',
      atalho ? '/#carteira/registrar-evolucao' : `/#paciente/${paciente}/diario`,
    );
    const catalogo = Promise.withResolvers<Response>();
    const consultasDoCaso: string[] = [];
    let consultasCatalogo = 0;
    vi.stubGlobal('fetch', async (entrada: URL | string) => {
      const { pathname } = new URL(entrada, location.origin);
      if (/^\/api\/pacientes\/[0-9a-f]{8}-/i.test(pathname)) consultasDoCaso.push(pathname);
      if (pathname === '/api/sessao') return Response.json(envelope(sessaoAdministrador));
      if (pathname === '/api/pacientes') return Response.json(envelope(pacientes));
      if (pathname === caminhoCaso) {
        const pessoa = pacientes.itens.find(({ id }) => id === paciente);
        if (!pessoa) throw new Error('Paciente fictício ausente');
        const { id, nome, nome_preferencia, versao } = pessoa;
        return Response.json(envelope({ id, nome, nome_preferencia, versao }));
      }
      if (pathname === `${caminhoCaso}/vinculo`)
        return Response.json(envelope({ paciente_id: paciente }));
      if (pathname === `${caminhoCaso}/diario`)
        return negado
          ? Response.json(criarErroPublico('sem_permissao', paciente), { status: 403 })
          : Response.json(envelope([]));
      if (pathname === '/api/diario/disponibilidade') {
        consultasCatalogo++;
        return catalogo.promise;
      }
      return new Response(null, { status: 503 });
    });
    const liberarCatalogo = async () => {
      catalogo.resolve(Response.json(envelope({ disponivel: true, areas: ['Fisioterapia'] })));
      await new Promise<void>((resolver) => setTimeout(resolver, 0));
    };

    try {
      await montarCascaParaTeste();
      if (atalho) {
        const linha = await within(document.body).findByRole(
          'button',
          {
            name: /Registrar evolução de Bruno/,
          },
          ESPERA,
        );
        expect(consultasCatalogo).toBe(0);
        expect(consultasDoCaso).toEqual([]);
        fireEvent.click(linha);
      }

      const painel = within(document.getElementById('ficha-view') as HTMLElement);
      await vi.waitFor(() => expect(consultasCatalogo).toBe(1), ESPERA);
      if (negado) {
        await vi.waitFor(
          () =>
            expect(document.getElementById('workspace-feedback')?.textContent).toContain(
              'Esta área não está liberada',
            ),
          ESPERA,
        );
        await liberarCatalogo();
        expect(painel.queryByRole('heading', { name: tituloEditor })).toBeNull();
      } else {
        await painel.findByText('Ainda não há registros no diário deste caso.', {}, ESPERA);
        if (atalho) {
          expect(painel.queryByRole('heading', { name: tituloEditor })).toBeNull();
          await liberarCatalogo();
          await painel.findByRole('heading', { name: tituloEditor }, ESPERA);
          expect(painel.getByText('Fisioterapia', { selector: 'option' })).toBeDefined();
        } else {
          const area = await painel.findByRole<HTMLInputElement>(
            'textbox',
            { name: 'Área (obrigatória)' },
            ESPERA,
          );
          const atividade = painel.getByRole<HTMLTextAreaElement>('textbox', {
            name: 'Atividade (obrigatória para publicar)',
          });
          fireEvent.input(area, { target: { value: 'Área fictícia em edição' } });
          fireEvent.input(atividade, { target: { value: 'Rascunho fictício' } });
          await liberarCatalogo();
          expect(painel.getByRole('textbox', { name: 'Área (obrigatória)' })).toBe(area);
          expect(area.value).toBe('Área fictícia em edição');
          expect(atividade.value).toBe('Rascunho fictício');
        }
      }
      expect(consultasDoCaso).toEqual([
        atalho ? `${caminhoCaso}/vinculo` : caminhoCaso,
        `${caminhoCaso}/retrato-equipe`,
        `${caminhoCaso}/diario`,
      ]);
    } finally {
      await liberarCatalogo();
    }
  },
  45_000,
);
