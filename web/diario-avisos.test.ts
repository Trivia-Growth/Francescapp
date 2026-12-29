// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { envelope } from './fixtures/comum.js';
import { PACIENTE_IDS, pacientes, sessaoAdministrador } from './fixtures/sessao.js';
import { montarCascaParaTeste } from './teste-casca.js';

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

it('dois avisos do mesmo caso mudam o destaque do Diário sem perder a evolução em edição', async () => {
  const paciente = PACIENTE_IDS[1];
  const caso = `/api/pacientes/${paciente}`;
  const registros = [1, 2].map((n) => ({
    diario_registro_id: `20000000-0000-4000-8000-00000000000${n}`,
    registro_id: `30000000-0000-4000-8000-00000000000${n}`,
    versao: 1,
    tipo: 'relato_familiar',
    autor_usuario_id: '40000000-0000-4000-8000-000000000001',
    estado: 'publicado',
    audiencia: 'equipe',
    atencao: true,
    retorno_solicitado: true,
    origem_conteudo: 'texto',
    responde_registro_id: null,
    tarefa_id: null,
    criado_em: '2026-11-05T12:00:00Z',
    consultas: 0,
    conteudo: { dataAcontecimento: '2026-11-05', descricao: `Relato fictício ${n}.` },
  }));
  const avisos = registros.map((r) => ({
    tipo: 'relato_em_atencao',
    paciente_id: paciente,
    chave_origem: `relato:${r.registro_id}`,
    instante: r.criado_em,
    destinatario_usuario_id: sessaoAdministrador.usuario.id,
    por_substituicao: false,
    lido: false,
    motivo: null,
  }));
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessaoAdministrador.session_id);
  window.history.replaceState(null, '', `/#paciente/${paciente}/diario`);
  const pessoa = pacientes.itens.find(({ id }) => id === paciente);
  if (!pessoa) throw new Error('Paciente fictício ausente');
  const { id, nome, nome_preferencia, versao } = pessoa;
  vi.stubGlobal('fetch', async (entrada: URL | string) => {
    const { pathname } = new URL(entrada, location.origin);
    if (pathname === '/api/sessao') return Response.json(envelope(sessaoAdministrador));
    if (pathname === '/api/avisos') return Response.json(envelope({ itens: avisos, nao_lidos: 2 }));
    if (pathname === '/api/pacientes') return Response.json(envelope(pacientes));
    if (pathname === caso) return Response.json(envelope({ id, nome, nome_preferencia, versao }));
    if (pathname === `${caso}/vinculo`) return Response.json(envelope({ paciente_id: paciente }));
    if (pathname === `${caso}/diario`) return Response.json(envelope(registros));
    if (pathname === '/api/diario/disponibilidade')
      return Response.json(envelope({ disponivel: true, areas: [] }));
    return new Response(null, { status: 503 });
  });
  await montarCascaParaTeste();
  const painel = within(document.getElementById('ficha-view') as HTMLElement);
  const editor = await painel.findByRole<HTMLTextAreaElement>(
    'textbox',
    { name: 'Atividade (obrigatória para publicar)' },
    { timeout: 15000 },
  );
  fireEvent.input(editor, { target: { value: 'Evolução em andamento.' } });
  const sino = document.getElementById('avisos-sino');
  if (!sino) throw new Error('Sino indisponível');
  for (const r of registros) {
    if (sino.getAttribute('aria-expanded') !== 'true') fireEvent.click(sino);
    const href = `#paciente/${paciente}/diario/${r.registro_id}`;
    const link = await vi.waitFor(() => {
      const aviso = document.querySelector<HTMLAnchorElement>(`#avisos-lista a[href="${href}"]`);
      if (!aviso) throw new Error('Aviso ausente.');
      return aviso;
    });
    fireEvent.click(link);
    await vi.waitFor(() => {
      expect(window.location.hash).toBe(href);
      expect(document.activeElement?.id).toBe(`diario-registro-${r.diario_registro_id}`);
      expect(painel.getByRole('article', { name: 'Relato destacado no Diário' })).toBe(
        document.activeElement,
      );
    });
    expect(painel.getByDisplayValue('Evolução em andamento.')).toBe(editor);
  }
}, 25000);
