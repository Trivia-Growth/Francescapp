import { useEffect, useRef, useState } from 'react';
import type { ResponsavelOpcao } from './acompanhamento-caso.js';
import { leituraPorSessao } from './consultas.js';
import type { CampoExtraCatalogo } from '../packages/contracts/src/plano-cuidado.ts';
import { contratosRotas } from '../packages/contracts/src/rotas.ts';
import type { ServicoPlanoCuidado } from './plano-cuidado.js';
import { Aba, Abas, FaixaAbas, PainelAba } from './componentes/ui/abas.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { confirmar } from './confirmacao.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { Interruptor } from './componentes/ui/interruptor.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { Superficie } from './componentes/ui/superficie.js';
import { Formulario, marcado, valorDe } from './telas/formulario.js';
import { MolduraTela } from './telas/moldura-tela.js';
import { Recuperacao, useCatalogoAdministrado } from './telas/catalogo-administrado.js';

type Aprovador = { usuario_id: string; ativo: boolean; versao: number };
type DadosPlano = {
  campos: readonly CampoExtraCatalogo[];
  aprovadores: readonly Aprovador[];
  equipe: readonly ResponsavelOpcao[];
};
type EnvioPlano =
  | { tipo: 'campo'; entrada: Parameters<NonNullable<ServicoPlanoCuidado['gravarCampoExtra']>>[0] }
  | {
      tipo: 'aprovador';
      entrada: Parameters<NonNullable<ServicoPlanoCuidado['gravarAprovador']>>[0];
    };

const ROTULOS_PERFIL = { administrador: 'Administrador', profissional: 'Profissional' };

/** Precedência (M1b): nome cadastrado, senão o e-mail literal; nunca um nome derivado do
 * e-mail. Sem nenhum dos dois, o rótulo que o catálogo já trazia. */
function identificarAprovador(pessoa: ResponsavelOpcao): string {
  const principal = pessoa.nome ?? pessoa.email;
  if (!principal) return pessoa.rotulo;
  return pessoa.perfil ? `${principal} · ${ROTULOS_PERFIL[pessoa.perfil]}` : principal;
}

const CATALOGO_ATUALIZADO = 'Catálogo e aprovadores atualizados.';
const CATALOGO_SALVANDO = 'Salvando alteração…';
const TIPOS_CAMPO: Record<CampoExtraCatalogo['tipo'], string> = {
  texto: 'Texto',
  numero: 'Número',
  data: 'Data',
  lista: 'Lista de opções',
};

const VAZIO: DadosPlano = { campos: [], aprovadores: [], equipe: [] };

/** Metadados globais. Cada escrita é reautorizada pelo servidor e pelo banco.
 *
 * A tela trata DOIS assuntos que não se misturam — o catálogo de campos adicionais e quem
 * pode aprovar —, e até aqui os dois eram empilhados numa rolagem só, separados apenas por
 * um `h3`. Agora cada um tem sua aba. A consulta continua sendo UMA, feita na montagem: as
 * duas abas leem os mesmos dados já carregados, então trocar de aba não refaz consulta
 * nenhuma nem remonta a moldura da tela (VIS-014). O envio sem confirmação fica fora das
 * abas de propósito: ele bloqueia os dois assuntos e precisa ser visto dos dois. */
export function TelaAdministracaoPlano({
  servico,
  acessoPerdido,
  consultarEquipe,
}: {
  servico: ServicoPlanoCuidado & { identidade: { usuario_id: string; session_id: string } };
  acessoPerdido: (erro: unknown) => void;
  consultarEquipe: () => Promise<readonly ResponsavelOpcao[]>;
}) {
  // Política da fatia 9b, a mesma da Equipe: quem aprova e a equipe são dado de permissão
  // que outro administrador muda. O guardado vive até 60 s, aparece na volta e é relido.
  const [emCache] = useState(() => {
    const cache = leituraPorSessao(
      servico.identidade,
      ['admin', 'plano-cuidado'],
      async (): Promise<DadosPlano> => {
        if (!servico.consultarCatalogo || !servico.consultarAprovadores)
          throw new Error('Serviço indisponível.');
        const [campos, aprovadores, equipe] = await Promise.all([
          servico.consultarCatalogo(),
          servico.consultarAprovadores(),
          consultarEquipe(),
        ]);
        return { campos, aprovadores, equipe };
      },
      60_000,
    );
    return { ...cache, leitura: { ...cache.leitura, revalidar: true } };
  });
  const confirmacao = useRef<AbortController | null>(null);
  const [ultimaIndicacao, definirUltimaIndicacao] = useState<{
    id: string;
    ativo: boolean;
    versao: number;
  } | null>(null);
  useEffect(() => () => confirmacao.current?.abort(), []);

  const catalogo = useCatalogoAdministrado<DadosPlano, EnvioPlano>(
    {
      consultar: emCache.consultar,
      // Sem camada `async` por cima: a promessa do serviço é devolvida como está, para
      // que a resposta — inclusive a recusa — chegue no mesmo instante em que chegaria
      // sem este despacho. Um `await` aqui só acrescentaria uma volta de espera.
      gravar: (envio, chave) => {
        if (envio.tipo === 'campo') {
          if (!servico.gravarCampoExtra) return Promise.reject(new Error('Serviço indisponível.'));
          return servico.gravarCampoExtra(envio.entrada, chave);
        }
        if (!servico.gravarAprovador) return Promise.reject(new Error('Serviço indisponível.'));
        return servico.gravarAprovador(envio.entrada, chave);
      },
    },
    acessoPerdido,
    {
      carregando: 'Carregando catálogo e aprovadores…',
      atualizado: CATALOGO_ATUALIZADO,
      salvando: CATALOGO_SALVANDO,
    },
    (envio, dados) =>
      envio.tipo === 'campo'
        ? dados.campos.some(
            (campo) =>
              campo.campo_id === envio.entrada.campo_id &&
              campo.versao === envio.entrada.versao_esperada + 1 &&
              campo.nome === envio.entrada.nome &&
              campo.tipo === envio.entrada.tipo &&
              campo.ativo === envio.entrada.ativo &&
              JSON.stringify(campo.opcoes) === JSON.stringify(envio.entrada.opcoes),
          )
        : dados.aprovadores.some(
            (item) =>
              item.usuario_id === envio.entrada.usuario_id_aprovador &&
              item.versao > envio.entrada.versao_esperada &&
              item.ativo === envio.entrada.ativo,
          ),
    VAZIO,
    emCache.leitura,
  );
  const { campos, aprovadores, equipe } = catalogo.dados;
  const salvo =
    ultimaIndicacao !== null &&
    aprovadores.some(
      (item) =>
        item.usuario_id === ultimaIndicacao.id &&
        item.ativo === ultimaIndicacao.ativo &&
        item.versao > ultimaIndicacao.versao,
    );
  useEffect(() => {
    if (!salvo) return;
    const tempo = setTimeout(() => definirUltimaIndicacao(null), 4_000);
    return () => clearTimeout(tempo);
  }, [salvo]);

  const tentativa = catalogo.tentativa;
  const tentativaAprovador = tentativa?.entrada.tipo === 'aprovador' ? tentativa : null;
  const mensagemIndicacao =
    catalogo.status === CATALOGO_SALVANDO && tentativaAprovador
      ? 'Salvando…'
      : salvo
        ? 'Salvo'
        : tentativaAprovador
          ? catalogo.ocupado
            ? 'Conferindo…'
            : tentativaAprovador.consultada
              ? 'Não foi salvo. Tente de novo.'
              : 'Não foi possível confirmar.'
          : '';

  if (catalogo.perdido) return null;

  const enviarCampo = (entrada: unknown) => {
    if (catalogo.bloqueado || !servico.gravarCampoExtra) return;
    const dados = contratosRotas.gravarCampoExtraPlano.entrada.safeParse(entrada);
    if (!dados.success) {
      catalogo.avisar('Confira nome, tipo e opções (1 a 20 opções, até 120 caracteres cada).');
      return;
    }
    catalogo.enviar({ tipo: 'campo', entrada: dados.data });
  };

  const enviarAprovador = async (id: string, ativo: boolean, versao: number) => {
    if (catalogo.bloqueado || confirmacao.current || !servico.gravarAprovador) return;
    const entrada = contratosRotas.gravarAprovadorPlano.entrada.safeParse({
      usuario_id_aprovador: id,
      ativo,
      versao_esperada: versao,
    });
    if (!entrada.success) {
      catalogo.avisar('Informe um identificador de colaborador válido.');
      return;
    }
    if (aprovadores.some((pessoa) => pessoa.usuario_id === id && pessoa.ativo === ativo)) {
      catalogo.avisar('A pessoa já tem essa situação.');
      return;
    }
    const pessoa = equipe.find((item) => item.usuario_id === id);
    const nome = pessoa?.nome ?? pessoa?.email ?? pessoa?.rotulo ?? 'esta pessoa';
    const controlador = new AbortController();
    confirmacao.current = controlador;
    try {
      const confirmado = await confirmar(
        {
          titulo: ativo
            ? `Permitir que ${nome} aprove objetivos do plano de cuidado?`
            : `Retirar de ${nome} a permissão para aprovar objetivos?`,
          detalhe: 'A aprovação registra a conferência dos objetivos do plano de cuidado.',
          acao: ativo ? 'Permitir aprovação' : 'Retirar permissão',
          cancelar: 'Cancelar',
        },
        controlador.signal,
      );
      if (!confirmado || controlador.signal.aborted) return;
      definirUltimaIndicacao({ id, ativo, versao });
      catalogo.enviar({ tipo: 'aprovador', entrada: entrada.data });
    } finally {
      confirmacao.current = null;
    }
  };

  return (
    <MolduraTela
      titulo="Campos do plano de cuidado"
      explicacao="Campos adicionais que aparecem nos objetivos do plano de cuidado."
      acao={
        !catalogo.ocupado && (catalogo.tentativa || catalogo.geracao === 0) ? (
          <Botao peso="discreto" aoAtivar={catalogo.atualizar}>
            Atualizar
          </Botao>
        ) : undefined
      }
      status={catalogo.status === CATALOGO_ATUALIZADO || tentativaAprovador ? '' : catalogo.status}
      ocupado={catalogo.ocupado}
      antes={
        tentativaAprovador ? (
          !catalogo.ocupado && (
            <div className="grid justify-items-start gap-2">
              {tentativaAprovador.consultada ? (
                <Botao peso="discreto" aoAtivar={catalogo.repetir}>
                  Repetir exatamente o envio conferido
                </Botao>
              ) : (
                <p className="m-0 text-meta text-texto-suave">
                  Use Atualizar para conferir a situação.
                </p>
              )}
            </div>
          )
        ) : (
          <Recuperacao
            alvo={
              tentativa?.entrada.tipo === 'campo' && catalogo.status !== CATALOGO_SALVANDO
                ? `Campo: ${tentativa.entrada.entrada.nome}`
                : null
            }
            podeRepetir={!catalogo.ocupado && tentativa?.consultada === true}
            aoRepetir={catalogo.repetir}
          />
        )
      }
    >
      {/* Nada de conteúdo antes da primeira leitura concluída: a região fica
          vazia de propósito e o esqueleto da folha desenha a forma do que vem,
          em vez de oferecer um formulário sobre dados que ainda não existem. */}
      {catalogo.geracao === 0 ? null : (
        <>
          <Abas defaultValue="campos">
            <FaixaAbas aria-label="Assuntos do plano de cuidado">
              <Aba value="campos">Campos adicionais</Aba>
              <Aba value="aprovadores" estado={String(aprovadores.length)}>
                Aprovadores
              </Aba>
            </FaixaAbas>
            <PainelAba value="campos" className="grid gap-4">
              <Superficie key={`novo-${String(catalogo.geracao)}`}>
                <FormularioCampo bloqueado={catalogo.bloqueado} aoEnviar={enviarCampo} />
              </Superficie>
              {campos.length === 0 ? (
                <EstadoVazio
                  titulo="Nenhum campo cadastrado."
                  texto="Crie um campo opcional acima."
                />
              ) : (
                <ul
                  aria-label="Campos adicionais"
                  className="m-0 list-none rounded-cartao border border-borda bg-superficie p-0"
                >
                  {campos.map((campo) => (
                    <li
                      key={`${campo.campo_id}-${String(campo.versao)}`}
                      className="border-t border-borda first:border-t-0"
                    >
                      <details className="px-sistema-4">
                        <summary className="grid min-h-[52px] cursor-pointer items-center gap-x-sistema-3 gap-y-1 rounded-campo py-sistema-2 sm:grid-cols-[minmax(0,1fr)_8rem_7rem_auto]">
                          <span className="wrap-anywhere text-item font-medium">{campo.nome}</span>
                          <span className="text-meta text-texto-suave">
                            {TIPOS_CAMPO[campo.tipo]}
                          </span>
                          <MarcaEstado
                            tom={campo.ativo ? 'padrao' : 'contorno'}
                            className="justify-self-start"
                          >
                            {campo.ativo ? 'Ativo' : 'Desativado'}
                          </MarcaEstado>
                          <span className="text-meta text-texto-suave">Editar</span>
                        </summary>
                        <div className="pb-sistema-4 pt-sistema-2">
                          <FormularioCampo
                            campo={campo}
                            bloqueado={catalogo.bloqueado}
                            aoEnviar={enviarCampo}
                          />
                        </div>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </PainelAba>
            <PainelAba value="aprovadores" className="grid gap-4">
              <output
                className={
                  ultimaIndicacao?.versao === 0 && mensagemIndicacao
                    ? 'text-meta text-texto-suave'
                    : 'sr-only'
                }
                aria-live="polite"
              >
                {ultimaIndicacao?.versao === 0 ? mensagemIndicacao : ''}
              </output>
              <Superficie
                titulo="Indicar aprovador"
                descricao="Administradores podem aprovar por padrão. Selecione um colaborador para indicar ou reativar um aprovador extra."
                key={`aprovador-${String(catalogo.geracao)}`}
              >
                <Formulario
                  className="m-0 grid max-w-none border-0 bg-transparent p-0"
                  aoEnviar={(formulario) => {
                    const escolhido = valorDe(formulario, 'colaborador').trim();
                    const existente = aprovadores.find((item) => item.usuario_id === escolhido);
                    void enviarAprovador(escolhido, true, existente?.versao ?? 0);
                  }}
                >
                  <fieldset
                    disabled={catalogo.bloqueado}
                    className="m-0 grid items-end gap-3 border-0 p-0 sm:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <legend className="sr-only">Indicar aprovador</legend>
                    <SelecaoAprimorada
                      id="plano-aprovador-colaborador"
                      name="colaborador"
                      rotulo="Colaborador"
                      required
                      defaultValue=""
                      classeEnvelope="mb-0 w-full max-w-[42ch]"
                    >
                      <option value="">Selecione um colaborador</option>
                      {equipe
                        .filter((pessoa) => pessoa.ativo)
                        .map((pessoa) => (
                          <option key={pessoa.usuario_id} value={pessoa.usuario_id}>
                            {identificarAprovador(pessoa)}
                          </option>
                        ))}
                    </SelecaoAprimorada>
                    <Botao peso="principal" tipo="submit" className="mt-2 min-w-44">
                      Indicar aprovador
                    </Botao>
                  </fieldset>
                </Formulario>
              </Superficie>
              {aprovadores.length === 0 ? (
                <EstadoVazio titulo="Nenhum aprovador extra indicado." />
              ) : (
                <ul
                  aria-label="Aprovadores"
                  className="m-0 list-none rounded-cartao border border-borda bg-superficie p-0"
                >
                  {aprovadores.map((aprovador) => {
                    const pessoa = equipe.find(
                      ({ usuario_id }) => usuario_id === aprovador.usuario_id,
                    );
                    const nome =
                      pessoa?.nome ??
                      pessoa?.email ??
                      pessoa?.rotulo ??
                      'Identificação indisponível';
                    const envio = tentativa?.entrada;
                    const salvando =
                      catalogo.status === CATALOGO_SALVANDO &&
                      envio?.tipo === 'aprovador' &&
                      envio.entrada.usuario_id_aprovador === aprovador.usuario_id;
                    const ativo = salvando ? envio.entrada.ativo : aprovador.ativo;
                    const mensagem =
                      ultimaIndicacao?.id === aprovador.usuario_id && ultimaIndicacao.versao > 0
                        ? mensagemIndicacao
                        : '';
                    return (
                      <li
                        key={aprovador.usuario_id}
                        className="grid min-w-0 items-center gap-x-6 gap-y-2 border-t border-borda px-sistema-4 py-sistema-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_minmax(13rem,auto)] lateral:grid-cols-[minmax(0,1fr)_18rem]"
                      >
                        {pessoa?.nome ? (
                          // Nome em cima; e-mail e perfil embaixo, secundários.
                          <span className="min-w-0 flex-1 wrap-anywhere">
                            <span className="block text-item font-medium">{pessoa.nome}</span>
                            <span className="block text-meta font-normal text-texto-suave">
                              {[pessoa.email, pessoa.perfil ? ROTULOS_PERFIL[pessoa.perfil] : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                        ) : (
                          <span className="min-w-0 flex-1 wrap-anywhere text-meta font-normal text-texto-suave">
                            {pessoa ? identificarAprovador(pessoa) : 'Identificação indisponível'}
                          </span>
                        )}
                        <div className="grid min-w-0 gap-1">
                          <Interruptor
                            rotulo="Pode aprovar objetivos"
                            aria-label={`Pode aprovar objetivos · ${nome}`}
                            aria-disabled={catalogo.bloqueado || undefined}
                            checked={ativo}
                            onChange={(evento) =>
                              void enviarAprovador(
                                aprovador.usuario_id,
                                evento.currentTarget.checked,
                                aprovador.versao,
                              )
                            }
                          />
                          <output
                            className={mensagem ? 'block text-meta text-texto-suave' : 'sr-only'}
                            aria-live="polite"
                          >
                            {mensagem}
                          </output>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </PainelAba>
          </Abas>
        </>
      )}
    </MolduraTela>
  );
}

function FormularioCampo({
  campo,
  bloqueado,
  aoEnviar,
}: {
  campo?: CampoExtraCatalogo;
  bloqueado: boolean;
  aoEnviar: (entrada: unknown) => void;
}) {
  const [tipo, definirTipo] = useState<string>(campo?.tipo ?? 'texto');
  const identificador = `plano-campo-${campo?.campo_id ?? 'novo'}`;
  const eLista = tipo === 'lista';
  return (
    <Formulario
      className="m-0 grid max-w-none border-0 bg-transparent p-0"
      aoEnviar={(formulario) =>
        aoEnviar({
          campo_id: campo?.campo_id ?? crypto.randomUUID(),
          nome: valorDe(formulario, 'nome'),
          tipo: valorDe(formulario, 'tipo'),
          opcoes:
            valorDe(formulario, 'tipo') === 'lista'
              ? valorDe(formulario, 'opcoes')
                  .split('\n')
                  .map((opcao) => opcao.trim())
                  .filter(Boolean)
              : null,
          ativo: campo ? marcado(formulario, 'ativo') : true,
          versao_esperada: campo?.versao ?? 0,
        })
      }
    >
      <fieldset
        disabled={bloqueado}
        className="m-0 grid min-w-0 items-end gap-sistema-3 border-0 p-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
      >
        <legend className="sr-only">
          {campo ? `Editar ${campo.nome}` : 'Novo campo adicional'}
        </legend>
        <Campo
          id={`${identificador}-nome`}
          name="nome"
          rotulo="Nome"
          defaultValue={campo?.nome ?? ''}
          placeholder="Ex.: Sessões contratadas no mês"
          classeEnvelope="mb-0"
          required
          maxLength={120}
        />
        <SelecaoAprimorada
          id={`${identificador}-tipo`}
          name="tipo"
          rotulo="Tipo"
          classeEnvelope="mb-0"
          defaultValue={campo?.tipo ?? 'texto'}
          onChange={(evento) => definirTipo(evento.target.value)}
        >
          <option value="texto">Texto</option>
          <option value="numero">Número</option>
          <option value="data">Data</option>
          <option value="lista">Lista de opções</option>
        </SelecaoAprimorada>
        {/* Fica montado e escondido: o controle continua existindo quando o tipo volta
              a ser lista, e a opção já escrita não se perde na ida e volta. */}
        <div hidden={!eLista} className="sm:col-span-full">
          <AreaTexto
            id={`${identificador}-opcoes`}
            name="opcoes"
            rotulo="Opções (uma por linha, de 1 a 20)"
            defaultValue={campo?.opcoes?.join('\n') ?? ''}
            placeholder="Ex.: Presencial"
            required={eLista}
          />
        </div>
        {campo ? (
          <Interruptor
            id={`${identificador}-ativo`}
            name="ativo"
            rotulo="Campo ativo"
            defaultChecked={campo.ativo}
          />
        ) : null}
        <Botao
          peso={campo ? 'secundario' : 'principal'}
          tipo="submit"
          className={campo ? 'justify-self-start' : 'sm:col-start-3 sm:row-start-1'}
        >
          {campo ? 'Salvar campo' : 'Adicionar campo'}
        </Botao>
      </fieldset>
    </Formulario>
  );
}
