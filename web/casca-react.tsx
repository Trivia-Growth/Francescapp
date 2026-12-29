import { createRef, type ComponentProps, type ReactElement, useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Confirmacoes } from './confirmacao.js';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import { avisoSinalOperacional } from '../packages/contracts/src/pendencia.js';
import { EstadoDeRede } from './estado-rede.js';
import { hashFicha, lerRotaFicha, type RotaFicha } from './ficha-paciente.js';
import { SessaoFotoPerfil } from './foto-perfil.js';
import { lerDestaqueAgenda } from './rota-compromisso.js';
import { TelaHomeProfissional, type ServicoHome } from './home-profissional.js';
import { AvisoInstalacao, GuiaInstalacao } from './guia-instalacao.js';
import { ROTA_INSTALACAO, useInstalacao } from './instalacao.js';
import { LimiteErroPainel } from './limite-erro-painel.js';
import { LinhasCarteira } from './linhas-carteira.js';
import { abaDaRotaFinanceira, avisarRota } from './navegacao-financeiro.js';
import { TelaRegrasAtendimento } from './regras-atendimento.js';
import type { ServicoRegrasAtendimento } from './servico-regras-atendimento-http.js';
import {
  type ComandoGaveta,
  type EntradaFamiliar,
  type EstadoNavegacao,
  NavegacaoCasca,
  navegacaoFamiliar,
} from './navegacao-casca.js';

type Navegacao = ComponentProps<typeof NavegacaoCasca>;
type Carteira = {
  raiz: HTMLElement;
  destinoFiltros: HTMLElement;
  abrir: (paciente: PacienteLista) => void;
};
type Entrada = {
  destinoLogin: HTMLElement;
  destinoRede: HTMLElement;
  destinoCadastro: HTMLElement;
  login: ReactElement;
  cadastro: ReactElement;
  focarCadastro: () => void;
};

type Rota =
  | { tipo: 'ficha'; ficha: RotaFicha }
  | { tipo: 'administracao'; area: string }
  | { tipo: 'home' | 'regras' | 'instalacao' | 'carteira' | 'agenda' };

type Vista =
  | {
      tipo: 'home';
      destino: HTMLElement;
      servico: ServicoHome;
      acessoPerdido: (erro: unknown) => void;
    }
  | {
      tipo: 'regras';
      destino: HTMLElement;
      servico: ServicoRegrasAtendimento;
      perfilGuia?: import('../packages/contracts/src/tour.js').Tour;
      /** Quem administra a Configuração, onde estes textos são editados. */
      podeEditar: boolean;
    }
  | {
      tipo: 'instalacao';
      destino: HTMLElement;
    }
  | {
      tipo: 'administracao' | 'ficha';
      destino: HTMLElement;
      chave: string;
      tela: ReactElement;
      aoTentarNovamente: () => void;
    };

let enderecoTratado = '';

export function lerRota(hash = window.location.hash): Rota {
  const ficha = lerRotaFicha(hash);
  if (ficha) return { tipo: 'ficha', ficha };
  // `#administracao` sem área é a entrada geral: abre o índice na área padrão (redesign 3.1).
  // As abas do Financeiro têm endereço próprio (fatia 7): a área continua `financeiro`.
  if (abaDaRotaFinanceira(hash)) return { tipo: 'administracao', area: 'financeiro' };
  const administracao = /^#administracao(?:\/([a-z-]{1,32}))?$/.exec(hash);
  if (administracao) return { tipo: 'administracao', area: administracao[1] ?? '' };
  if (hash === '#agenda' || lerDestaqueAgenda(hash)) return { tipo: 'agenda' };
  if (hash === '#regras') return { tipo: 'regras' };
  if (hash === ROTA_INSTALACAO) return { tipo: 'instalacao' };
  return { tipo: hash === '' || hash === '#home' ? 'home' : 'carteira' };
}

/** Recebe apenas a primeira página familiar autorizada e sem recorte de busca. */
export function resolverEntradaFamiliar(pagina: {
  itens: readonly Pick<PacienteLista, 'id'>[];
  proximo_cursor: string | null;
}): EntradaFamiliar {
  if (pagina.proximo_cursor !== null || pagina.itens.length > 1) return 'escolher';
  const pessoa = pagina.itens[0];
  if (!pessoa) return 'sem-vinculo';
  return lerRotaFicha(hashFicha(pessoa.id, 'dados')) ? { id: pessoa.id } : 'escolher';
}

export function gravarRota(hash: string, acao: 'push' | 'replace'): void {
  const destino = hash === '#home' ? '' : hash;
  const { pathname, search } = window.location;
  window.history[`${acao}State`](window.history.state, '', `${pathname}${search}${destino}`);
  enderecoTratado = window.location.href;
  avisarRota();
}

function PainelCasca({
  children,
  aoTentarNovamente,
}: {
  children: ReactElement;
  aoTentarNovamente?: () => void;
}) {
  const [tentativa, definirTentativa] = useState(0);
  return (
    <LimiteErroPainel
      key={tentativa}
      aoTentarNovamente={() => {
        aoTentarNovamente?.();
        definirTentativa((anterior) => anterior + 1);
      }}
    >
      {children}
    </LimiteErroPainel>
  );
}

function conteudoDaVista(vista: Vista, instalacao: ReturnType<typeof useInstalacao>): ReactElement {
  switch (vista.tipo) {
    case 'home':
      return (
        <PainelCasca key="home">
          <TelaHomeProfissional
            servico={vista.servico}
            acessoPerdido={vista.acessoPerdido}
            nivelTitulo={2}
          />
        </PainelCasca>
      );
    case 'regras':
      return (
        <PainelCasca key="regras">
          <TelaRegrasAtendimento
            perfilGuia={vista.perfilGuia}
            servico={vista.servico}
            podeEditar={vista.podeEditar}
          />
        </PainelCasca>
      );
    case 'instalacao':
      return <GuiaInstalacao {...instalacao} />;
    case 'administracao':
    case 'ficha':
      return (
        <LimiteErroPainel
          key={`${vista.tipo}:${vista.chave}`}
          aoTentarNovamente={vista.aoTentarNovamente}
        >
          {vista.tela}
        </LimiteErroPainel>
      );
  }
}

function Casca({
  vista,
  aoHistorico,
  navegacao,
  carteira,
  agenda,
  destinoAgenda,
  entrada,
  destinoOrientacaoFamiliar,
  destinoAvisoInstalacao,
}: {
  vista: Vista | null;
  aoHistorico: () => void;
  navegacao: Navegacao;
  carteira: Carteira & { pacientes: readonly PacienteLista[]; filtros: ReactElement | null };
  agenda: ReactElement | null;
  destinoAgenda: HTMLElement;
  entrada: Entrada;
  destinoOrientacaoFamiliar: HTMLElement | null;
  destinoAvisoInstalacao: HTMLElement | null;
}) {
  const [tentativaAgenda, definirTentativaAgenda] = useState(0);
  const [tentativaEntrada, definirTentativaEntrada] = useState(0);
  const instalacao = useInstalacao();
  useEffect(() => {
    const eventos = new window.AbortController();
    enderecoTratado = window.location.href;
    const voltarOuAvancar = () => {
      enderecoTratado = window.location.href;
      aoHistorico();
    };
    window.addEventListener('popstate', voltarOuAvancar, { signal: eventos.signal });
    window.addEventListener(
      'hashchange',
      () => {
        // Uma mesma navegação pode disparar popstate e hashchange, nesta ordem.
        if (window.location.href !== enderecoTratado) voltarOuAvancar();
      },
      { signal: eventos.signal },
    );
    return () => eventos.abort();
  }, [aoHistorico]);

  return (
    <SessaoFotoPerfil
      value={navegacao.estado.visivel ? navegacao.estado.fotoConta?.identidade : undefined}
    >
      <Confirmacoes />
      {navegacao.estado.visivel
        ? createPortal(
            <PainelCasca>
              <NavegacaoCasca {...navegacao} />
            </PainelCasca>,
            navegacao.barra,
          )
        : null}
      {createPortal(
        <PainelCasca aoTentarNovamente={entrada.focarCadastro}>{entrada.cadastro}</PainelCasca>,
        entrada.destinoCadastro,
      )}
      {createPortal(
        <PainelCasca>
          <EstadoDeRede />
        </PainelCasca>,
        entrada.destinoRede,
      )}
      {createPortal(
        <LimiteErroPainel
          key={tentativaEntrada}
          aoTentarNovamente={() => definirTentativaEntrada((anterior) => anterior + 1)}
        >
          {entrada.login}
        </LimiteErroPainel>,
        entrada.destinoLogin,
      )}
      {createPortal(
        <PainelCasca>
          <>
            <LinhasCarteira pacientes={carteira.pacientes} aoAbrir={carteira.abrir} />
            {carteira.pacientes.some((paciente) => paciente.sinal) ? (
              <p className="francescato-escopo">{avisoSinalOperacional}</p>
            ) : null}
          </>
        </PainelCasca>,
        carteira.raiz,
      )}
      {carteira.filtros
        ? createPortal(<PainelCasca>{carteira.filtros}</PainelCasca>, carteira.destinoFiltros)
        : null}
      {destinoOrientacaoFamiliar &&
      navegacao.estado.visivel &&
      navegacaoFamiliar(navegacao.estado) &&
      navegacao.estado.entradaFamiliar === 'escolher'
        ? createPortal(
            <p data-escolha-familiar>
              Escolha quem você acompanha para ver o que a equipe compartilhou.
            </p>,
            destinoOrientacaoFamiliar,
          )
        : null}
      {destinoAvisoInstalacao &&
      navegacao.estado.visivel &&
      vista?.tipo !== 'instalacao' &&
      instalacao.mostrarAviso
        ? createPortal(
            <AvisoInstalacao
              dispensar={() => {
                instalacao.dispensar();
                document.getElementById('titulo-casca')?.focus();
              }}
            />,
            destinoAvisoInstalacao,
          )
        : null}
      {vista ? createPortal(conteudoDaVista(vista, instalacao), vista.destino) : null}
      {agenda
        ? createPortal(
            <LimiteErroPainel
              key={`${agenda.key}:${tentativaAgenda}`}
              aoTentarNovamente={() => definirTentativaAgenda((anterior) => anterior + 1)}
            >
              {agenda}
            </LimiteErroPainel>,
            destinoAgenda,
          )
        : null}
    </SessaoFotoPerfil>
  );
}

/** Durante a transição, as vistas convertidas são renderizadas dentro dos
 * contêineres existentes, preservando os pontos de foco e a montagem do HTML. */
export function iniciarCasca(
  raiz: HTMLElement,
  aoHistorico: () => void,
  opcoes: Omit<Navegacao, 'comando' | 'estado'>,
  carteira: Carteira,
  destinoAgenda: HTMLElement,
  entrada: Entrada,
) {
  const arvore = createRoot(raiz);
  const comando = createRef<ComandoGaveta>();
  const destinoOrientacaoFamiliar = document.getElementById('casca-orientacao-familiar');
  const destinoAvisoInstalacao = document.getElementById('casca-aviso-instalacao');
  let encerrada = false;
  let vista: Vista | null = null;
  let agenda: ReactElement | null = null;
  let filtros: ReactElement | null = null;
  let pacientes: readonly PacienteLista[] = [];
  let estado: EstadoNavegacao = {
    visivel: false,
    destino: 'home',
    home: false,
    administracao: false,
    perfil: '',
    pessoa: '',
    area: '',
    avisos: null,
  };
  const atualizar = () => {
    if (!encerrada)
      flushSync(() =>
        arvore.render(
          <Casca
            vista={vista}
            aoHistorico={aoHistorico}
            navegacao={{ ...opcoes, estado, comando }}
            carteira={{ ...carteira, pacientes, filtros }}
            agenda={agenda}
            destinoAgenda={destinoAgenda}
            entrada={entrada}
            destinoOrientacaoFamiliar={destinoOrientacaoFamiliar}
            destinoAvisoInstalacao={destinoAvisoInstalacao}
          />,
        ),
      );
  };
  atualizar();
  return {
    desenhar(proxima: Vista | null) {
      vista = proxima;
      atualizar();
    },
    fecharVista(tipo: Vista['tipo']) {
      if (vista?.tipo !== tipo) return;
      vista = null;
      atualizar();
    },
    desenharAgenda(tela: ReactElement | null) {
      agenda = tela;
      atualizar();
    },
    atualizarNavegacao(dados: Partial<EstadoNavegacao>) {
      const mudouAudiencia = dados.familia !== undefined && dados.familia !== estado.familia;
      estado = {
        ...estado,
        ...(mudouAudiencia || dados.visivel === false ? { entradaFamiliar: null } : {}),
        ...dados,
        ...(mudouAudiencia || dados.visivel === false || dados.pessoa === '' ? { caso: null } : {}),
      };
      atualizar();
    },
    atualizarLista(itens: readonly PacienteLista[]) {
      pacientes = itens;
      atualizar();
    },
    desenharFiltros(tela: ReactElement | null) {
      filtros = tela;
      atualizar();
    },
    fecharGaveta() {
      flushSync(() => comando.current?.fechar());
    },
    origemDaGaveta() {
      return comando.current?.origem() ?? null;
    },
    encerrar() {
      if (encerrada) return;
      encerrada = true;
      arvore.unmount();
    },
  };
}
