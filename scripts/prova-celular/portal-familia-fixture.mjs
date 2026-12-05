import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.ts';
import {
  feedPortalFamiliaSchema,
  instantePortalFamiliaSchema,
  marcaPortalFamiliaSchema,
} from '../../packages/contracts/src/portal-familia.ts';
import { envelope, id, USUARIO_ID } from '../../web/fixtures/comum.ts';
import { pacientes } from '../../web/fixtures/sessao.ts';
import { cookieFixture, fluxoFixture, objetivo } from './francescato-fixture.mjs';

export const perfisPortal = ['dedicado', 'gerenciado', 'sem-vinculo', 'alheio'];
export const [casoA, casoB, casoAlheio] = pacientes.itens;
export const rotaVinculos = '/api/familiar/pacientes';
export const rotaPortal = (pessoa = casoA) => `${rotaVinculos}/${pessoa.id}/portal`;
export const rotaPlano = (pessoa = casoA) => `/api/pacientes/${pessoa.id}/plano`;
export const rotaDiario = (pessoa = casoA) => `/api/pacientes/${pessoa.id}/diario`;
export const nomeObjetivo = objetivo;
export { cookieFixture, fluxoFixture };

const projecao = ({ id, nome, nome_preferencia, versao }) => ({
  id,
  nome,
  nome_preferencia,
  versao,
});
const sucesso = (dados) => ({ status: 200, corpo: envelope(dados) });

export function erroPortal(codigo) {
  return { status: statusErroHttp[codigo], corpo: criarErroPublicoSemCampos(codigo, id(99, 1)) };
}

export function identidadePortal(perfil) {
  const indice = perfisPortal.indexOf(perfil);
  if (indice < 0) throw new Error('Perfil fictício desconhecido.');
  const modo = perfil === 'dedicado' ? 'familiar' : 'interno';
  return {
    modo,
    chaveFluxo: `fluxo-${modo}`,
    sessao: id(92, indice + 1),
    usuario: id(93, indice + 1),
    caminhoSessao: modo === 'familiar' ? '/api/familiar/sessao' : '/api/sessao',
  };
}

export function estadoPortal(perfil, extra = 'normal') {
  const porPerfil = {
    dedicado: [casoA],
    gerenciado: [casoA, casoB],
    'sem-vinculo': [],
    alheio: [casoAlheio],
  };
  return {
    ...identidadePortal(perfil),
    perfil,
    extra,
    pessoas: porPerfil[perfil].map(projecao),
    marca: new Map(),
    corte: new Date(Date.now() - 60_000).toISOString(),
  };
}

export function transportePortal(caminho, headers, estado) {
  const cookies = headers.cookie?.split(';').map((c) => c.trim()) ?? [];
  const sessao = caminho === estado.caminhoSessao ? undefined : estado.sessao;
  return (
    headers['x-fluxo'] === fluxoFixture &&
    headers['x-sessao'] === sessao &&
    cookies.includes(`${cookieFixture.name}=${cookieFixture.value}`)
  );
}

function itensPortal(caso, estado) {
  const total = caso.id === casoA.id ? 23 : 1;
  const marca = estado.marca.get(caso.id);
  const indice = [casoA, casoB, casoAlheio].findIndex((pessoa) => pessoa.id === caso.id);
  return Array.from({ length: total }, (_, n) => {
    const publicado_em = new Date(Date.parse(estado.corte) - (n + 1) * 1000).toISOString();
    return {
      tipo: ['orientacao', 'documento', 'diario'][n % 3],
      id: id(94 + indice, n + 1),
      publicado_em,
      novo: marca === undefined || Date.parse(publicado_em) > Date.parse(marca),
    };
  });
}

export function responderPortal(url, metodo, estado) {
  const caminho = url.pathname;
  if (estado.sessaoRevogada) return erroPortal('nao_autenticado');
  if (caminho === estado.caminhoSessao && metodo === 'GET')
    return sucesso({
      session_id: estado.sessao,
      usuario: { id: estado.usuario, perfil: 'familia', ativo: true, versao: 1 },
      capacidades: [],
    });
  if (caminho === rotaVinculos && metodo === 'GET')
    return sucesso({ itens: estado.pessoas, proximo_cursor: null });
  if (caminho === '/api/diario/disponibilidade' && metodo === 'GET')
    return sucesso({ disponivel: true, areas: [] });

  const [, pacienteId, recurso] =
    /^\/api\/(?:familiar\/)?pacientes\/([a-f0-9-]{36})(?:\/(.+))?$/.exec(caminho) ?? [];
  const pessoa = estado.pessoas.find(({ id: identificador }) => identificador === pacienteId);
  if (!pessoa) return erroPortal('sem_permissao');
  if (caminho === `${rotaVinculos}/${pessoa.id}` && metodo === 'GET') return sucesso(pessoa);
  if (caminho === rotaPlano(pessoa) && metodo === 'GET' && estado.extra === 'plano-401')
    return erroPortal('nao_autenticado');
  if (caminho === rotaPlano(pessoa) && metodo === 'GET')
    return sucesso({
      itens: [
        {
          objetivo_id: id(52, 1),
          ator_usuario_id: USUARIO_ID,
          data: '2026-11-18T12:00:00Z',
          versao: 1,
          visibilidade: 'publica',
          objetivo: {
            descricao: nomeObjetivo,
            area: 'Cuidado',
            responsavel: 'Equipe fictícia',
            situacaoInicial: 'Horário em definição',
            observacaoProgresso: 'Registro fictício',
            dataRevisao: '2026-12-09',
            estado: 'em andamento',
          },
        },
      ],
      proximo_cursor: null,
    });
  if (caminho === rotaDiario(pessoa) && metodo === 'GET') return sucesso([]);
  if (caminho !== rotaPortal(pessoa) || recurso !== 'portal') return erroPortal('nao_encontrado');
  if (estado.extra === 'portal-fechado') return erroPortal('nao_encontrado');
  if (estado.extra === 'portal-erro') return erroPortal('servico_indisponivel');
  if (metodo === 'POST') {
    const corte = instantePortalFamiliaSchema.safeParse(url.searchParams.get('corte'));
    if (!corte.success || Date.parse(corte.data) > Date.now())
      return erroPortal('entrada_invalida');
    const anterior = estado.marca.get(pessoa.id);
    const visto_ate =
      anterior && Date.parse(anterior) >= Date.parse(corte.data) ? anterior : corte.data;
    estado.marca.set(pessoa.id, visto_ate);
    return sucesso(marcaPortalFamiliaSchema.parse({ paciente_id: pessoa.id, visto_ate }));
  }
  if (metodo !== 'GET') return erroPortal('nao_encontrado');
  const cursor = url.searchParams.get('cursor');
  const proximo = btoa(`${estado.perfil}/${pessoa.id}/segunda-pagina`);
  if (cursor && cursor !== proximo) return erroPortal('entrada_invalida');
  const itens = estado.extra === 'portal-vazio' ? [] : itensPortal(pessoa, estado);
  return sucesso(
    feedPortalFamiliaSchema.parse({
      paciente_id: pessoa.id,
      corte: estado.corte,
      equipe: [],
      itens: cursor ? itens.slice(20) : itens.slice(0, 20),
      proximo_cursor: !cursor && itens.length > 20 ? proximo : null,
    }),
  );
}
