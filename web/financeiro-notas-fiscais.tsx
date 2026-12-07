import { Download, FileText } from 'lucide-react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import {
  type ConsultaNotasFiscais,
  type NotaFiscal,
  type RegistrarNotaFiscal,
  registrarNotaFiscalSchema,
  tamanhoPaginaNotasFiscais,
} from '../packages/contracts/src/financeiro-notas-fiscais.ts';
import {
  MIMES_COMPROVANTE,
  TAMANHO_MAXIMO_COMPROVANTE_BYTES,
} from '../packages/contracts/src/financeiro.ts';
import { bytesParaBase64 } from '../packages/contracts/src/transcricao.ts';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import {
  BotaoOcupavel,
  CLASSES_CARTAO,
  CLASSES_FORM,
  CampoTexto,
  type EstadoCatalogo,
  EscolhaPorNome,
  Recado,
  codigoDe,
  diaLegivel,
  formatarCentavos,
  instanteLegivel,
  lerCentavos,
  opcoesCasos,
  opcoesProfissionais,
  useCiclo,
} from './financeiro.js';
import { correntes } from './financeiro-receita.js';
import type {
  ServicoFinanceiro,
  ServicoNotasFiscais,
  ServicoReceita,
} from './servico-financeiro-http.js';

const TIPOS: Record<NotaFiscal['tipo'], string> = {
  nf_familia: 'NF emitida à família',
  nf_profissional: 'NF recebida do profissional',
  recibo_profissional: 'Recibo recebido do profissional',
};

const EXTENSOES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

function mensagem(erro: string) {
  switch (erro) {
    case 'sem_permissao':
    case 'nao_autenticado':
      return 'O acesso às notas fiscais não está disponível para esta sessão.';
    case 'nao_encontrado':
      return 'O vínculo ou anexo não está mais disponível. Atualize a consulta.';
    case 'pendencia_externa':
      return 'O envio ficou pendente. Tente novamente com os mesmos dados e arquivo.';
    default:
      return 'Não foi possível concluir. Confira os dados ou tente novamente.';
  }
}

function ListaNotas({ notas, competencia }: { notas: ServicoNotasFiscais; competencia: string }) {
  const { estado, executar } = useCiclo<NotaFiscal[]>();
  const [criterio, definirCriterio] = useState<ConsultaNotasFiscais>({ competencia });
  const [baixando, definirBaixando] = useState('');
  const [recado, definirRecado] = useState('');
  const [tentativa, definirTentativa] = useState(0);
  const ancora = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: executar protege a resposta por geração e tentativa dispara a reconsulta.
  useEffect(() => {
    void executar(() => notas.listar(criterio));
  }, [notas, criterio, tentativa]);

  async function baixar(nota: NotaFiscal) {
    definirBaixando(nota.id);
    definirRecado('');
    try {
      const blob = await notas.baixar(nota.id);
      const extensao = EXTENSOES[blob.type];
      if (!extensao) throw new Error();
      if (!ancora.current?.isConnected) return;
      const endereco = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `anexo-fiscal.${extensao}`;
      link.href = endereco;
      link.click();
      setTimeout(() => URL.revokeObjectURL(endereco), 1000);
      definirRecado('Download solicitado.');
    } catch (erro) {
      definirRecado(mensagem(codigoDe(erro)));
    } finally {
      definirBaixando('');
    }
  }

  const itens = estado.fase === 'ok' ? estado.dados.slice(0, tamanhoPaginaNotasFiscais) : [];
  const ultimo = itens.at(-1);
  return (
    <div ref={ancora} className="grid gap-sistema-4" aria-busy={estado.fase === 'carregando'}>
      {estado.fase === 'ocioso' || estado.fase === 'carregando' ? (
        <Esqueleto ocupado>Carregando notas fiscais…</Esqueleto>
      ) : null}
      {estado.fase === 'erro' ? (
        <div className="grid gap-sistema-2">
          <Recado texto={mensagem(estado.codigo)} />
          <Botao peso="secundario" aoAtivar={() => definirTentativa((vez) => vez + 1)}>
            Tentar novamente
          </Botao>
        </div>
      ) : null}
      {estado.fase === 'ok' && itens.length === 0 ? (
        <Recado texto="Nenhuma nota ou recibo neste mês." />
      ) : null}
      {itens.length ? (
        <ul className="m-0 grid list-none gap-sistema-3 p-0">
          {itens.map((nota) => (
            <li
              key={nota.id}
              className="flex min-w-0 flex-wrap items-center justify-between gap-sistema-3 border-b border-borda pb-sistema-3"
            >
              <div className="min-w-0 flex-1">
                <p className="m-0 break-words font-medium">
                  {TIPOS[nota.tipo]} · {nota.numero}
                </p>
                <p className="m-0 text-meta text-sistema-texto-secundario">
                  {diaLegivel(nota.emitida_em)} · {formatarCentavos(nota.valor_centavos)}
                </p>
              </div>
              <Botao
                peso="secundario"
                disabled={!!baixando}
                aria-label={`Baixar anexo do registro ${nota.numero}`}
                aoAtivar={() => void baixar(nota)}
              >
                <Download size={16} aria-hidden="true" />
                {baixando === nota.id ? 'Baixando…' : 'Baixar'}
              </Botao>
            </li>
          ))}
        </ul>
      ) : null}
      {criterio.ate_id ? (
        <Botao peso="secundario" aoAtivar={() => definirCriterio({ competencia })}>
          Voltar ao início
        </Botao>
      ) : null}
      {estado.fase === 'ok' && estado.dados.length > tamanhoPaginaNotasFiscais && ultimo ? (
        <Botao
          peso="secundario"
          aoAtivar={() =>
            definirCriterio({ competencia, ate_data: ultimo.emitida_em, ate_id: ultimo.id })
          }
        >
          Ver notas anteriores
        </Botao>
      ) : null}
      <Recado texto={recado} />
    </div>
  );
}

function VinculosDaFamilia({ caso, receita }: { caso: string; receita: ServicoReceita }) {
  const { estado, executar } = useCiclo<Awaited<ReturnType<ServicoReceita['consultarCaso']>>>();
  const [cobranca, definirCobranca] = useState('');
  const idCobranca = useId();
  const idRecebimento = useId();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a consulta segue a família selecionada.
  useEffect(() => {
    void executar(() => receita.consultarCaso(caso));
  }, [caso, receita]);
  if (estado.fase === 'erro') return <Recado texto={mensagem(estado.codigo)} />;
  if (estado.fase !== 'ok') return <Recado texto="Carregando cobranças…" />;
  const cobrancas = correntes(estado.dados.cobrancas, (linha) => linha.cobranca_id).filter(
    (linha) => !linha.cancelada,
  );
  const recebimentos = correntes(estado.dados.recebimentos, (linha) => linha.recebimento_id).filter(
    (linha) => !linha.cancelado && linha.cobranca_id === cobranca,
  );
  if (!cobrancas.length) return <Recado texto="Ainda não há cobrança ativa para esta família." />;
  return (
    <>
      <SelecaoSimples
        id={idCobranca}
        rotulo="Cobrança"
        name="cobranca"
        required
        value={cobranca}
        onChange={(evento) => definirCobranca(evento.currentTarget.value)}
      >
        <option value="">Selecione a cobrança</option>
        {cobrancas.map((linha) => (
          <option key={linha.cobranca_id} value={linha.cobranca_id}>
            {linha.tipo === 'mensalidade' ? 'Mensalidade' : 'Avulso'} ·{' '}
            {diaLegivel(linha.vencimento)} · {formatarCentavos(linha.valor_centavos)}
          </option>
        ))}
      </SelecaoSimples>
      {cobranca ? (
        <SelecaoSimples
          key={cobranca}
          id={idRecebimento}
          rotulo="Recebimento (opcional)"
          name="recebimento"
        >
          <option value="">Sem vínculo com recebimento</option>
          {recebimentos.map((linha) => (
            <option key={linha.recebimento_id} value={linha.recebimento_id}>
              {diaLegivel(linha.data)} · {formatarCentavos(linha.valor_centavos)}
            </option>
          ))}
        </SelecaoSimples>
      ) : null}
    </>
  );
}

function TurnosApurados({
  profissional,
  competencia,
  consultar,
}: {
  profissional: string;
  competencia: string;
  consultar: ServicoFinanceiro['consultarApuracao'];
}) {
  const { estado, executar } =
    useCiclo<Awaited<ReturnType<ServicoFinanceiro['consultarApuracao']>>>();
  const id = useId();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a consulta segue o profissional e o mês selecionados.
  useEffect(() => {
    const [ano, mes] = competencia.split('-').map(Number);
    if (ano === undefined || mes === undefined) return;
    const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    void executar(() =>
      consultar({
        profissional_usuario_id: profissional,
        periodo_inicio: competencia,
        periodo_fim: `${competencia.slice(0, 8)}${ultimoDia}`,
      }),
    );
  }, [profissional, competencia, consultar]);
  if (estado.fase === 'erro') return <Recado texto={mensagem(estado.codigo)} />;
  if (estado.fase !== 'ok') return <Recado texto="Carregando turnos apurados…" />;
  const turnos = estado.dados.linhas.filter((linha) => linha.situacao === 'apurada');
  if (!turnos.length)
    return <Recado texto="Nenhum turno apurado para este profissional no mês selecionado." />;
  return (
    <SelecaoSimples id={id} rotulo="Turno apurado" name="turno" required>
      <option value="">Selecione o turno</option>
      {turnos.map((linha) => (
        <option key={linha.turno_id} value={linha.turno_id}>
          {instanteLegivel(linha.data, true)} · {formatarCentavos(linha.valor_centavos)}
        </option>
      ))}
    </SelecaoSimples>
  );
}

export default function PainelNotasFiscais({
  notas,
  receita,
  consultarApuracao,
  catalogo,
  competenciaInicial,
  aoGravar,
}: {
  notas: ServicoNotasFiscais;
  receita: ServicoReceita;
  consultarApuracao: ServicoFinanceiro['consultarApuracao'];
  catalogo?: EstadoCatalogo;
  competenciaInicial: string;
  aoGravar: (estado: boolean) => void;
}) {
  const [tipo, definirTipo] = useState<NotaFiscal['tipo']>('nf_familia');
  const [competencia, definirCompetencia] = useState(competenciaInicial);
  const [caso, definirCaso] = useState('');
  const [profissional, definirProfissional] = useState('');
  const [recado, definirRecado] = useState('');
  const [gravando, definirGravando] = useState(false);
  const [vez, definirVez] = useState(0);
  const [pendencia, definirPendencia] = useState(false);
  const tentativa = useRef<{
    nota: RegistrarNotaFiscal;
    chave: string;
    formulario: HTMLFormElement;
  } | null>(null);
  const enviando = useRef(false);
  const tipoId = useId();

  async function registrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;
    const formulario = evento.currentTarget;
    const dados = new FormData(formulario);
    const arquivo = dados.get('anexo');
    const mime = MIMES_COMPROVANTE.find((item) => arquivo instanceof File && arquivo.type === item);
    if (
      !(arquivo instanceof File) ||
      !mime ||
      !arquivo.size ||
      arquivo.size > TAMANHO_MAXIMO_COMPROVANTE_BYTES
    ) {
      definirRecado('Anexe um PDF, JPEG, PNG ou WebP de até 5 MB.');
      return;
    }
    const recebimento = String(dados.get('recebimento') ?? '');
    const vinculo: RegistrarNotaFiscal['vinculo'] =
      tipo === 'nf_familia'
        ? {
            tipo,
            cobranca_id: String(dados.get('cobranca') ?? ''),
            ...(recebimento ? { recebimento_id: recebimento } : {}),
          }
        : { tipo, turno_id: String(dados.get('turno') ?? '') };
    if (
      !(tipo === 'nf_familia'
        ? 'cobranca_id' in vinculo && vinculo.cobranca_id
        : 'turno_id' in vinculo && vinculo.turno_id)
    ) {
      definirRecado(
        tipo === 'nf_familia' ? 'Selecione a cobrança da família.' : 'Selecione o turno apurado.',
      );
      return;
    }
    const valor = lerCentavos(String(dados.get('valor')));
    if (!valor || valor > 1_000_000_000) {
      definirRecado('Informe um valor em reais com até dois decimais.');
      return;
    }
    enviando.current = true;
    definirGravando(true);
    aoGravar(true);
    try {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      const nota = registrarNotaFiscalSchema.parse({
        numero: dados.get('numero'),
        emitida_em: dados.get('data'),
        valor_centavos: valor,
        vinculo,
        anexo: {
          arquivo_base64: bytesParaBase64(bytes),
          mime_type: mime,
          tamanho_bytes: bytes.byteLength,
        },
      });
      // Os mesmos dados e bytes retomam a reserva mesmo após recarregar a tela.
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify(nota)),
      );
      const chave = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      tentativa.current = { nota, chave, formulario };
      await enviarTentativa();
    } catch (erro) {
      definirRecado(mensagem(codigoDe(erro)));
    } finally {
      liberarEnvio();
    }
  }

  function liberarEnvio() {
    enviando.current = false;
    definirGravando(false);
    aoGravar(false);
  }

  async function enviarTentativa() {
    const atual = tentativa.current;
    if (!atual) return;
    definirRecado('Enviando anexo e registrando documento…');
    try {
      await notas.registrar(atual.nota, atual.chave);
      atual.formulario.reset();
      tentativa.current = null;
      definirPendencia(false);
      definirCaso('');
      definirProfissional('');
      definirCompetencia(`${atual.nota.emitida_em.slice(0, 7)}-01`);
      definirVez((anterior) => anterior + 1);
      definirRecado('Registro fiscal salvo.');
    } catch (erro) {
      const codigo = codigoDe(erro);
      const incerto = codigo === 'pendencia_externa' || codigo === 'servico_indisponivel';
      definirPendencia(incerto);
      if (!incerto) tentativa.current = null;
      definirRecado(mensagem(incerto ? 'pendencia_externa' : codigo));
    }
  }

  async function retomar() {
    if (enviando.current || !tentativa.current) return;
    enviando.current = true;
    definirGravando(true);
    aoGravar(true);
    try {
      await enviarTentativa();
    } finally {
      liberarEnvio();
    }
  }

  return (
    <>
      <section className={CLASSES_CARTAO} aria-label="Registrar nota ou recibo">
        <div className="flex items-center gap-sistema-2">
          <FileText size={18} aria-hidden="true" />
          <h3 className="m-0">Registrar nota ou recibo</h3>
        </div>
        <form className={CLASSES_FORM} onSubmit={(evento) => void registrar(evento)}>
          <fieldset
            disabled={gravando || pendencia}
            className="m-0 grid min-w-0 gap-sistema-3 border-0 p-0"
          >
            <SelecaoSimples
              id={tipoId}
              rotulo="Tipo de documento"
              value={tipo}
              onChange={(evento) => {
                const entrada = evento.currentTarget.value;
                if (
                  entrada === 'nf_familia' ||
                  entrada === 'nf_profissional' ||
                  entrada === 'recibo_profissional'
                )
                  definirTipo(entrada);
              }}
            >
              {Object.entries(TIPOS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </SelecaoSimples>
            {tipo === 'nf_familia' ? (
              <>
                <EscolhaPorNome
                  rotulo="Família acompanhada"
                  opcoes={opcoesCasos(catalogo)}
                  valor={caso}
                  aoMudar={definirCaso}
                  catalogo={catalogo}
                  vazio="Nenhuma família disponível."
                />
                {caso ? <VinculosDaFamilia key={caso} caso={caso} receita={receita} /> : null}
              </>
            ) : (
              <>
                <EscolhaPorNome
                  rotulo="Profissional"
                  opcoes={opcoesProfissionais(catalogo)}
                  valor={profissional}
                  aoMudar={definirProfissional}
                  catalogo={catalogo}
                  vazio="Nenhum profissional disponível."
                />
                {profissional ? (
                  <TurnosApurados
                    key={`${profissional}:${competencia}`}
                    profissional={profissional}
                    competencia={competencia}
                    consultar={consultarApuracao}
                  />
                ) : null}
              </>
            )}
            <div className="grid gap-sistema-3 intermediaria:grid-cols-2">
              <CampoTexto rotulo="Número" name="numero" maxLength={80} required />
              <CampoTexto
                rotulo="Valor em reais"
                name="valor"
                inputMode="decimal"
                placeholder="ex.: 0,00"
                required
              />
            </div>
            <CampoTexto rotulo="Data de emissão" name="data" type="date" required />
            <CampoTexto
              rotulo="Anexo"
              name="anexo"
              type="file"
              accept={MIMES_COMPROVANTE.join(',')}
              required
              dica="PDF, JPEG, PNG ou WebP, até 5 MB."
            />
            <BotaoOcupavel tipo="submit" ocupado={gravando}>
              Salvar registro fiscal
            </BotaoOcupavel>
          </fieldset>
          {pendencia ? (
            <BotaoOcupavel ocupado={gravando} aoAtivar={() => void retomar()}>
              Retomar o envio pendente
            </BotaoOcupavel>
          ) : null}
          <Recado texto={recado} />
        </form>
      </section>
      <section className={CLASSES_CARTAO} aria-label="Registros fiscais">
        <h3 className="m-0">Registros fiscais</h3>
        <CampoTexto
          rotulo={tipo === 'nf_familia' ? 'Mês dos registros' : 'Mês dos registros e dos turnos'}
          type="month"
          value={competencia.slice(0, 7)}
          onChange={(evento) => {
            if (/^\d{4}-(0[1-9]|1[0-2])$/.test(evento.currentTarget.value)) {
              definirCompetencia(`${evento.currentTarget.value}-01`);
            }
          }}
          disabled={gravando || pendencia}
        />
        <ListaNotas key={`${competencia}:${vez}`} notas={notas} competencia={competencia} />
      </section>
    </>
  );
}
