// @vitest-environment jsdom
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.js';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const casoId = '10000000-0000-4000-8000-00000000000b';
const outroCasoId = '10000000-0000-4000-8000-00000000000c';
const sessionId = '20000000-0000-4000-8000-000000000002';
const usuarioId = '30000000-0000-4000-8000-000000000002';
const envelope = (dados: unknown) => Response.json({ dados, request_id: casoId });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

const rotas = [
  { rota: '#home', foraDaPagina: false },
  { rota: '#carteira', foraDaPagina: false },
  { rota: `#paciente/${casoId}/dados`, foraDaPagina: false },
  { rota: `#paciente/${casoId}/dados`, foraDaPagina: true },
];

it.each(
  (['interno', 'familiar', 'google'] as const).flatMap((modo) =>
    rotas.map((destino) => ({ modo, ...destino })),
  ),
)(
  'restauração familiar via $modo em $rota (fora da página: $foraDaPagina) espera o perfil e só lê sua projeção',
  async ({ modo, rota, foraDaPagina }) => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    window.history.replaceState(null, '', rota);
    sessionStorage.setItem('modo-acesso', modo);
    sessionStorage.setItem(`fluxo-${modo}`, 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem(`sessao-${modo}`, sessionId);
    const sessao = modo === 'familiar' ? '/api/familiar/sessao' : '/api/sessao';
    const carteira = '/api/familiar/pacientes';
    const caso = `${carteira}/${casoId}`;
    const portal = `${caso}/portal`;
    const avisos = `${caso}/avisos`;
    const rede = `${caso}/rede`;
    const plano = `/api/pacientes/${casoId}/plano`;
    const acompanhamento = `${caso}/acompanhamento`;
    const turno = `/api/pacientes/${casoId}/ultimo-turno-compartilhado`;
    // 2C-1: o cartão do nome de preferência lê a própria projeção editável; 404 = edição desligada.
    const cadastro = `${caso}/cadastro`;
    // 2C-2: o cartão de contatos lê os contatos da própria conta; 404 = função desligada.
    const contatos = `${caso}/contatos-familia`;
    const pedidos: string[] = [];
    const pessoa = {
      id: casoId,
      nome: 'Pessoa Fictícia da Família',
      nome_preferencia: null,
      versao: 1,
    };
    const outraPessoa = { ...pessoa, id: outroCasoId, nome: 'Outro Caso Fictício' };
    const respostaSessao = Promise.withResolvers<Response>();
    const respostaCaso = Promise.withResolvers<Response>();

    vi.stubGlobal('fetch', async (entrada: URL | string, opcoes?: RequestInit) => {
      const { pathname } = new URL(String(entrada), window.location.origin);
      // O tour (J13) só lê a marca da própria pessoa e tem provas próprias; fica fora da lista que
      // guarda "a família lê apenas a própria projeção".
      if (pathname === '/api/tour')
        return Response.json({
          dados: { ativo: false, tour: 'familia', estado: null },
          request_id: casoId,
        });
      // Registra o início do pedido, inclusive se for cancelado mais tarde.
      pedidos.push(`${opcoes?.method ?? 'GET'} ${pathname}`);
      if (pathname === sessao) return respostaSessao.promise;
      if (pathname === carteira)
        return envelope({
          itens: foraDaPagina ? [outraPessoa] : [pessoa, outraPessoa],
          proximo_cursor: foraDaPagina ? 'pagina-familiar-seguinte' : null,
        });
      if (pathname === caso) return respostaCaso.promise;
      if (pathname === portal)
        return envelope({
          paciente_id: casoId,
          itens: [{ tipo: 'diario', id: casoId, publicado_em: '2026-12-02T18:00:00Z', novo: true }],
          corte: '2026-12-02T21:00:00Z',
          equipe: [],
          proximo_cursor: null,
        });
      if (pathname === plano) return envelope({ itens: [], proximo_cursor: null });
      if (pathname === avisos) return envelope({ itens: [], nao_lidos: 0, proximo_cursor: null });
      if (
        pathname === acompanhamento ||
        pathname === turno ||
        pathname === `${caso}/circulo` ||
        pathname === cadastro ||
        pathname === contatos
      )
        return Response.json(criarErroPublicoSemCampos('nao_encontrado', casoId), { status: 404 });
      return new Response(null, { status: 403 });
    });

    await montarCascaParaTeste();
    await vi.waitFor(() => expect(pedidos).toEqual([`GET ${sessao}`]));
    expect(document.getElementById('patients-view')?.hidden).toBe(true);
    expect(document.getElementById('ficha-title')).toBeNull();

    respostaSessao.resolve(
      envelope({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      }),
    );
    const entradaFamiliar = [`GET ${sessao}`, `GET ${carteira}`];
    if (rota.startsWith('#paciente/')) {
      const antesDoPortal = foraDaPagina ? [...entradaFamiliar, `GET ${caso}`] : entradaFamiliar;
      if (foraDaPagina) {
        await vi.waitFor(() => expect(pedidos).toEqual(antesDoPortal));
        expect(document.getElementById('ficha-title')).toBeNull();
        expect(document.querySelector('[data-portal-familia]')).toBeNull();
      }
      respostaCaso.resolve(envelope(pessoa));
      await vi.waitFor(() => {
        expect(document.getElementById('ficha-title')?.textContent).toBe(pessoa.nome);
        const painel = document.getElementById('ficha-painel');
        expect(painel?.textContent).toContain('Registro compartilhado no Diário');
        expect(painel?.textContent).toContain(
          'Os objetivos do cuidado aparecem aqui quando a equipe os compartilhar.',
        );
      });
      expect(window.location.hash).toBe(rota);
      // As projeções do portal carregam em paralelo após a sessão e o vínculo.
      expect(pedidos.slice(0, antesDoPortal.length)).toEqual(antesDoPortal);
      await vi.waitFor(() =>
        expect(pedidos.slice(antesDoPortal.length).sort()).toEqual(
          [
            `GET ${portal}`,
            `GET ${plano}`,
            `GET ${acompanhamento}`,
            `GET ${turno}`,
            `GET ${avisos}`,
            `GET ${rede}`,
            `GET ${caso}/circulo`,
            `GET ${cadastro}`,
            `GET ${contatos}`,
            // Sondagem da 2A antes de montar o cadastro e relato (C3).
            'GET /api/familiar/cadastro-relato/disponibilidade',
          ].sort(),
        ),
      );
      // Desligada, a edição não aparece nem derruba o Portal.
      expect(document.querySelector('[aria-labelledby^="nome-preferencia-"]')).toBeNull();
    } else {
      const lista = document.getElementById('lista-view');
      await vi.waitFor(() => expect(lista?.textContent).toContain(pessoa.nome));
      expect(pedidos).toEqual(entradaFamiliar);
    }
  },
);
