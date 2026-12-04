import { Fragment, useEffect, useRef, useState } from 'react';
import { classesAreaTexto, classesCampo } from './componentes/ui/campo.js';
import {
  tipoConfiguracaoSchema,
  valorCompativel,
  valorConfiguracaoSchema,
  type ConfiguracaoSistema,
  type ValorConfiguracao,
} from '../packages/contracts/src/configuracao-sistema.ts';
import type { ServicoConfiguracaoSistema } from './servico-configuracao-sistema-http.ts';
import { Botao } from './componentes/ui/botao.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { Formulario } from './telas/formulario.js';
import { MolduraTela } from './telas/moldura-tela.js';

const formatadorInstante = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function instanteLegivel(iso: string): string | null {
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? null : formatadorInstante.format(instante);
}

type ControleConfiguracao = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** Converte o que a pessoa digitou no tipo que a chave espera. Devolve `undefined` quando o
 * texto não forma um valor válido — a tela recusa antes de chamar o servidor, e o servidor
 * recusa de novo contra o tipo gravado no banco. */
function lerCampo(
  tipo: ConfiguracaoSistema['tipo'],
  controle: ControleConfiguracao,
): ValorConfiguracao | undefined {
  if (tipo === 'booleano') return (controle as HTMLInputElement).checked;
  if (tipo === 'numero') {
    const numero = Number(controle.value.trim().replace(',', '.'));
    return controle.value.trim() && Number.isFinite(numero) ? numero : undefined;
  }
  if (tipo === 'texto') {
    const texto = controle.value.trim();
    // Vazio é valor legítimo do catálogo (por exemplo, raiz Drive não configurada).
    // Restrições por chave pertencem ao servidor/banco, não a um piso global na tela.
    return texto.length <= 600 ? texto : undefined;
  }
  const itens = controle.value
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 0);
  const validado = valorConfiguracaoSchema.safeParse(itens);
  return validado.success && Array.isArray(validado.data) ? validado.data : undefined;
}

function textoDoValor(valor: ValorConfiguracao): string {
  return Array.isArray(valor) ? valor.join('\n') : String(valor);
}

function ajudaDoItem(item: ConfiguracaoSistema, tipo: ConfiguracaoSistema['tipo']): string {
  const descricoes: string[] = [];
  if (item.descricao) descricoes.push(item.descricao);
  if (tipo === 'lista') descricoes.push('Escreva uma opção por linha.');
  if (typeof item.minimo === 'number' && typeof item.maximo === 'number')
    descricoes.push(`Valor aceito entre ${String(item.minimo)} e ${String(item.maximo)}.`);
  else if (typeof item.minimo === 'number')
    descricoes.push(`Valor mínimo: ${String(item.minimo)}.`);
  else if (typeof item.maximo === 'number')
    descricoes.push(`Valor máximo: ${String(item.maximo)}.`);
  return descricoes.join(' ');
}

function autoriaDoItem(
  item: ConfiguracaoSistema,
  nomeDoUsuario?: (usuarioId: string) => string | undefined,
): string {
  const quando = instanteLegivel(item.atualizado_em);
  if (!item.atualizado_por_usuario_id) return 'Ainda no valor original, sem alteração registrada.';
  const quem =
    nomeDoUsuario?.(item.atualizado_por_usuario_id) ??
    `usuário ${item.atualizado_por_usuario_id.slice(0, 8)}`;
  return quando ? `Última alteração por ${quem} em ${quando}.` : `Última alteração por ${quem}.`;
}

/** Tela de administração da configuração do sistema.
 *
 * O catálogo de chaves vem do banco (definido por migration): a tela edita VALOR, nunca cria,
 * renomeia ou muda o tipo de uma chave. Ligar um serviço aqui não concede permissão a ninguém —
 * autorização continua sendo verificada no servidor e no banco a cada chamada. */
export function TelaConfiguracaoSistema({
  servico,
  nomeDoUsuario,
  retidos,
}: {
  servico: ServicoConfiguracaoSistema;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
  /** O que esta sessão já leu (até 60 s, `lerGuardado` em `main.ts`): aparece recuado e
   *  bloqueado enquanto a releitura da montagem não volta. */
  retidos?: readonly ConfiguracaoSistema[];
}) {
  const [tela, definirTela] = useState<{
    itens: readonly ConfiguracaoSistema[];
    /** Chaves cuja versão no servidor passou da que está em edição. */
    mudaram: ReadonlySet<string>;
    geracao: number;
    carregando: boolean;
    /** Leitura do catálogo falhou: não é o mesmo que catálogo vazio confirmado. */
    falhou: boolean;
    status: string;
  }>({
    itens: retidos ?? [],
    mudaram: new Set(),
    geracao: 0,
    carregando: true,
    falhou: false,
    status: 'Carregando ajustes…',
  });
  const ativa = useRef(true);
  const servicoRef = useRef(servico);
  servicoRef.current = servico;
  // Ajustes com rascunho local (valor diferente do lido). A releitura não os remonta.
  const sujos = useRef(new Set<string>());

  /** Releitura completa (montagem e Recarregar): remonta todos os ajustes. */
  const carregar = async (mensagemInicial = 'Carregando ajustes…') => {
    definirTela((anterior) => ({ ...anterior, carregando: true, status: mensagemInicial }));
    try {
      const itens = await servicoRef.current.listar();
      if (!ativa.current) return;
      sujos.current.clear();
      definirTela((anterior) => ({
        itens,
        mudaram: new Set(),
        geracao: anterior.geracao + 1,
        carregando: false,
        falhou: false,
        status:
          itens.length === 0
            ? 'Nenhum ajuste disponível.'
            : `${String(itens.length)} ${itens.length === 1 ? 'ajuste disponível' : 'ajustes disponíveis'}.`,
      }));
    } catch {
      if (!ativa.current) return;
      definirTela((anterior) => ({
        itens: [],
        mudaram: new Set(),
        geracao: anterior.geracao + 1,
        carregando: false,
        falhou: true,
        status: 'Não foi possível carregar os ajustes. Tente recarregar.',
      }));
    }
  };

  /** Releitura depois de salvar ou de pedir o valor atual de um ajuste (VIS-024-B).
   *
   * Concilia sem descartar edição alheia: o ajuste salvo (ou pedido) volta com o valor e a
   * versão do servidor; os demais com rascunho local ficam como estão, na versão que foi
   * lida, e por isso um envio posterior ainda é conferido pela versão esperada e recebe o
   * conflito se alguém mudou aquela chave. Os sem rascunho recebem o valor atual. */
  // Gravações confirmadas por chave: uma releitura antiga nunca regride abaixo delas.
  const confirmados = useRef(new Map<string, ConfiguracaoSistema>());
  const geracaoConciliacao = useRef(0);
  const conciliar = async (chave: string, confirmado?: ConfiguracaoSistema): Promise<boolean> => {
    if (confirmado) confirmados.current.set(chave, confirmado);
    const geracao = ++geracaoConciliacao.current;
    const releitura = await servicoRef.current.listar().catch(() => null);
    if (!ativa.current) return false;
    // Duas conciliações em paralelo: só a mais nova publica. As gravações confirmadas da
    // anterior já estão em `confirmados` e entram nesta.
    if (geracao !== geracaoConciliacao.current) return releitura !== null;
    const maisNovo = (lido: ConfiguracaoSistema) => {
      const gravado = confirmados.current.get(lido.chave);
      return gravado && gravado.versao > lido.versao ? gravado : lido;
    };
    definirTela((anterior) => {
      const lidos = new Map((releitura ?? []).map((item) => [item.chave, maisNovo(item)]));
      if (!releitura)
        for (const gravado of confirmados.current.values()) lidos.set(gravado.chave, gravado);
      // Releitura falhou: só as gravações confirmadas mudam; o aviso de divergência fica.
      const mudaram = new Set(releitura ? [] : anterior.mudaram);
      const itens = anterior.itens.flatMap((atual) => {
        const lido = lidos.get(atual.chave) ?? (releitura ? undefined : atual);
        // Chave que saiu do catálogo autorizado sai da tela, com ou sem rascunho.
        if (!lido) return [];
        if (atual.chave === chave && (releitura || confirmado)) {
          mudaram.delete(atual.chave);
          return [lido];
        }
        if (!sujos.current.has(atual.chave)) return [lido];
        if (lido.versao !== atual.versao) mudaram.add(atual.chave);
        return [atual];
      });
      for (const [chaveNova, novo] of lidos)
        if (!anterior.itens.some((item) => item.chave === chaveNova)) itens.push(novo);
      return { ...anterior, itens, mudaram };
    });
    if (releitura || confirmado) sujos.current.delete(chave);
    return releitura !== null;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: é a montagem da tela, e só ela. A máquina lê serviço, textos e estado por referência viva, então uma lista de dependências aqui só criaria releitura a cada repintura.
  useEffect(() => {
    void carregar();
    return () => {
      ativa.current = false;
    };
  }, []);

  return (
    <div data-largura="ampla" className="grid gap-4">
      <MolduraTela
        titulo="Configuração do sistema"
        explicacao="Estes ajustes valem para toda a plataforma. Mudar um valor aqui não dá nem tira permissão de ninguém: quem pode ver e editar cada coisa continua sendo decidido pelo acesso de cada pessoa."
        acao={
          <Botao disabled={tela.carregando} aoAtivar={() => void carregar()}>
            Recarregar
          </Botao>
        }
        status={tela.status}
        ocupado={tela.carregando}
      >
        {tela.itens.length === 0 ? (
          tela.carregando || tela.falhou ? null : (
            <EstadoVazio titulo="Nenhum ajuste disponível para esta conta." />
          )
        ) : (
          <ul
            className="configuracao-ajustes"
            aria-label="Ajustes do sistema"
            key={`ajustes-${String(tela.geracao)}`}
          >
            {tela.itens.map((item) => (
              <li key={item.chave}>
                <Ajuste
                  item={item}
                  bloqueado={tela.carregando}
                  mudouNoServidor={tela.mudaram.has(item.chave)}
                  nomeDoUsuario={nomeDoUsuario}
                  aoAlterar={(sujo) => {
                    if (sujo) sujos.current.add(item.chave);
                    else sujos.current.delete(item.chave);
                  }}
                  aoPedirAtual={() => conciliar(item.chave)}
                  aoGravar={async (valor) => {
                    const atualizado = await servicoRef.current.gravar({
                      configuracao_chave: item.chave,
                      valor,
                      versao_esperada: item.versao,
                    });
                    if (!ativa.current) return;
                    definirTela((anterior) => ({
                      ...anterior,
                      status: `“${atualizado.rotulo}” salvo.`,
                    }));
                    await conciliar(item.chave, atualizado);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </MolduraTela>
    </div>
  );
}

function Ajuste({
  item,
  bloqueado,
  mudouNoServidor,
  nomeDoUsuario,
  aoAlterar,
  aoPedirAtual,
  aoGravar,
}: {
  item: ConfiguracaoSistema;
  bloqueado: boolean;
  mudouNoServidor: boolean;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
  aoAlterar: (sujo: boolean) => void;
  aoPedirAtual: () => Promise<boolean>;
  aoGravar: (valor: ValorConfiguracao) => Promise<void>;
}) {
  const tipo = tipoConfiguracaoSchema.parse(item.tipo);
  const [salvando, definirSalvando] = useState(false);
  const [aviso, definirAviso] = useState('');
  const [erroCampo, definirErroCampo] = useState('');
  /** Conflito de versão ou resultado desconhecido: oferece conferir o valor atual. */
  const [conferir, definirConferir] = useState(false);
  const [ligado, definirLigado] = useState(item.valor === true);
  const restaurarFoco = useRef(false);
  // Nova versão aplicada a este ajuste (salvo ou valor atual pedido): o controle remonta com
  // o valor do servidor e o foco volta a ele se tinha saído com a remontagem.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reage só à troca de versão.
  useEffect(() => {
    definirLigado(item.valor === true);
    definirErroCampo('');
    if (!restaurarFoco.current) return;
    restaurarFoco.current = false;
    // O controle tem o id do ajuste; o formulário dele é o alvo do foco perdido.
    const controle = document.getElementById(identificador);
    const formulario = controle?.closest('form');
    if (controle && formulario && !formulario.contains(document.activeElement)) controle.focus();
  }, [item.versao]);
  const identificador = `configuracao-${item.chave.replace(/[^a-z0-9]+/g, '-')}`;
  const ajuda = ajudaDoItem(item, tipo);
  // Um rótulo visível por controle (SC-VIS-024-A): o título do ajuste é o `<label>`.
  const descritores = [
    ajuda ? `${identificador}-ajuda` : '',
    `${identificador}-erro`,
    `${identificador}-autoria`,
  ]
    .filter(Boolean)
    .join(' ');
  const comuns = {
    id: identificador,
    name: 'valor',
    'aria-describedby': descritores,
    'aria-invalid': erroCampo ? true : undefined,
  } as const;
  const opcoesConhecidas = tipo === 'texto' && item.opcoes && item.opcoes.length > 0;
  // Valor atual fora do catálogo não é descartado em silêncio: ele aparece marcado,
  // para a pessoa ver o que está valendo antes de trocar.
  const foraDaLista =
    opcoesConhecidas && typeof item.valor === 'string' && !item.opcoes?.includes(item.valor)
      ? item.valor
      : null;
  const original = textoDoValor(item.valor);

  const marcarAlteracao = (controle: ControleConfiguracao) => {
    const atual =
      tipo === 'booleano' ? String((controle as HTMLInputElement).checked) : controle.value;
    aoAlterar(atual !== original);
    if (erroCampo) definirErroCampo('');
  };

  const enviar = (formulario: HTMLFormElement) => {
    if (salvando || bloqueado) return;
    const controle = formulario.elements.namedItem('valor') as ControleConfiguracao | null;
    if (!controle) return;
    const valor = lerCampo(tipo, controle);
    if (valor === undefined || !valorCompativel(tipo, valor)) {
      definirErroCampo(
        tipo === 'lista'
          ? 'Escreva pelo menos uma opção, uma por linha.'
          : 'Confira o valor informado.',
      );
      definirAviso('');
      controle.focus();
      return;
    }
    definirErroCampo('');
    definirConferir(false);
    definirSalvando(true);
    definirAviso('Salvando…');
    restaurarFoco.current = true;
    void aoGravar(valor)
      .then(() => {
        definirAviso('Salvo.');
      })
      .catch((erro: unknown) => {
        restaurarFoco.current = false;
        const codigo =
          erro && typeof erro === 'object' && 'codigo' in erro ? String(erro.codigo) : '';
        // Recusa confirmada é diferente de resultado desconhecido: sem resposta, o ajuste pode
        // ter sido gravado, e a pessoa confere antes de reenviar. O servidor ainda protege
        // pela versão esperada.
        const desconhecido = codigo !== 'conflito_versao' && codigo !== 'sem_permissao';
        if (codigo === 'conflito_versao' || desconhecido) definirConferir(true);
        definirAviso(
          codigo === 'conflito_versao'
            ? 'Alguém alterou este ajuste enquanto você editava. Veja o valor atual e tente de novo.'
            : codigo === 'sem_permissao'
              ? 'Sua conta não pode alterar esta configuração.'
              : 'Não foi possível confirmar se o ajuste foi salvo. Veja o valor atual antes de enviar de novo.',
        );
      })
      .finally(() => definirSalvando(false));
  };

  const controle =
    tipo === 'booleano' ? (
      <span className="configuracao-interruptor">
        <input
          {...comuns}
          type="checkbox"
          className="h-5 w-5 flex-none accent-primaria"
          defaultChecked={item.valor === true}
          disabled={salvando}
          onChange={(evento) => {
            definirLigado(evento.currentTarget.checked);
            marcarAlteracao(evento.currentTarget);
          }}
        />
        <span aria-hidden="true">{ligado ? 'Ativado' : 'Desativado'}</span>
      </span>
    ) : tipo === 'numero' ? (
      <input
        {...comuns}
        type="number"
        inputMode="decimal"
        className={classesCampo(Boolean(erroCampo), 'configuracao-controle-curto')}
        // A faixa vem do catálogo do banco (migration `20261128100000`), não da tela:
        // aqui ela só é APRESENTADA. Quem recusa valor fora da faixa é o banco; sem
        // isto a pessoa só descobriria a faixa ao receber a recusa.
        min={typeof item.minimo === 'number' ? item.minimo : undefined}
        max={typeof item.maximo === 'number' ? item.maximo : undefined}
        defaultValue={original}
        readOnly={salvando}
        onChange={(evento) => marcarAlteracao(evento.currentTarget)}
      />
    ) : opcoesConhecidas ? (
      <SelecaoAprimorada
        {...comuns}
        aria-labelledby={`${identificador}-rotulo`}
        defaultValue={original}
        disabled={salvando}
        onChange={(evento) => marcarAlteracao(evento.currentTarget)}
      >
        {foraDaLista === null ? null : (
          <option value={foraDaLista}>{`${foraDaLista} (fora da lista atual)`}</option>
        )}
        {(item.opcoes ?? []).map((opcao) => (
          <option key={opcao} value={opcao}>
            {opcao}
          </option>
        ))}
      </SelecaoAprimorada>
    ) : tipo === 'texto' ? (
      <input
        {...comuns}
        type="text"
        maxLength={600}
        className={classesCampo(Boolean(erroCampo))}
        defaultValue={original}
        readOnly={salvando}
        onChange={(evento) => marcarAlteracao(evento.currentTarget)}
      />
    ) : (
      <textarea
        {...comuns}
        rows={4}
        placeholder="Uma opção por linha"
        className={classesAreaTexto(Boolean(erroCampo))}
        defaultValue={original}
        readOnly={salvando}
        onChange={(evento) => marcarAlteracao(evento.currentTarget)}
      />
    );

  return (
    <Formulario aoEnviar={enviar} noValidate className="configuracao-ajuste">
      <div className="configuracao-ajuste-contexto">
        <label id={`${identificador}-rotulo`} htmlFor={identificador}>
          {item.rotulo}
        </label>
        {ajuda ? <p id={`${identificador}-ajuda`}>{ajuda}</p> : null}
      </div>
      <div className="configuracao-ajuste-controle">
        {/* O controle é não controlado: remontá-lo pela versão aplica o valor do servidor. */}
        <Fragment key={item.versao}>{controle}</Fragment>
        <p id={`${identificador}-erro`} className="configuracao-ajuste-erro">
          {erroCampo}
        </p>
        <p id={`${identificador}-autoria`} className="configuracao-ajuste-autoria">
          {autoriaDoItem(item, nomeDoUsuario)}
        </p>
        {mudouNoServidor ? (
          <p className="configuracao-ajuste-autoria">
            Este ajuste mudou no servidor enquanto você editava; ao salvar, a versão será conferida.
          </p>
        ) : null}
        <div className="configuracao-ajuste-acoes">
          <Botao peso="principal" tipo="submit" salvando={salvando} aria-disabled={bloqueado}>
            Salvar
          </Botao>
          {conferir || mudouNoServidor ? (
            <Botao
              peso="secundario"
              disabled={salvando}
              aoAtivar={() => {
                definirAviso('Consultando o valor atual…');
                restaurarFoco.current = true;
                void aoPedirAtual().then((confirmado) => {
                  if (confirmado) {
                    definirConferir(false);
                    definirAviso('Valor atual carregado.');
                    return;
                  }
                  restaurarFoco.current = false;
                  definirAviso('Não foi possível consultar o valor atual. Tente de novo.');
                });
              }}
            >
              Ver valor atual
            </Botao>
          ) : null}
          <p
            // biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o que as telas e as provas já usam; `<output>` muda a semântica de formulário e o gancho que as provas procuram.
            role="status"
            aria-live="polite"
            className={salvando ? 'sr-only' : 'configuracao-ajuste-aviso'}
          >
            {aviso}
          </p>
        </div>
      </div>
    </Formulario>
  );
}
