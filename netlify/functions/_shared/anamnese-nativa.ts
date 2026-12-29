import { mesmaPerguntaOrientada } from '../../../packages/contracts/src/pergunta-anamnese.ts';
import {
  lerRoteiroAnamnese,
  type SugestaoAnamnese,
} from '../../../packages/contracts/src/roteiro-anamnese.ts';
import { calcularIdade } from '../../../packages/cadastro/src/idade.ts';
import { dataNascimentoSchema } from '../../../packages/contracts/src/cadastro.ts';
import {
  type FaixaEtariaAnamnese,
  validarSecoesAnamnese,
  consultarHistoricoAnamneseSchema,
  respostaAnamnesePrivadaSchema,
  salvarAnamneseSchema,
  secoesAnamneseSchema,
  type SecaoAnamnese,
} from '../../../packages/contracts/src/anamnese.ts';
import { secaoDePreAnamnese } from '../../../packages/contracts/src/pre-anamnese.ts';
import { secaoRelatoPortal } from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import {
  campoCifradoSchema,
  dadosAtestadoSchema,
  resultadoAtestacaoSchema,
  type CampoCifrado,
} from '../../../packages/contracts/src/rpc.ts';
import { chaveIdempotenciaSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';

type Aad = {
  tabela: 'cadastro.anamnese_versao';
  paciente_id: string;
  registro_id: string;
  versao: number;
  campo: 'conteudo';
  formato: 1;
};
type AadNascimento = {
  tabela: 'cadastro.paciente';
  registro_id: string;
  campo: 'data_nascimento';
  formato: 1;
};

export function faixaDaAnamnese(nascimento: string, agora?: Date): FaixaEtariaAnamnese | null {
  const data = dataNascimentoSchema.safeParse(nascimento);
  const idade = data.success ? calcularIdade(data.data, agora) : null;
  if (idade === null) return null;
  if (idade < 12) return 'infantil';
  return idade < 18 ? 'adolescente' : 'adulto';
}

type Identidade = { usuario_id: string; session_id: string };
type Autorizacao =
  | { estado: 'autorizado'; identidade: Identidade }
  | { estado: 'nao_autenticado' | 'sem_permissao' | 'servico_indisponivel' };
type Comando =
  | { operacao: 'ler'; paciente_id: string }
  | { operacao: 'historico'; paciente_id: string; antes_versao?: number }
  | {
      operacao: 'gravar' | 'incorporar_pre_anamnese' | 'incorporar_relato_portal';
      paciente_id: string;
      versao_esperada: number;
      secoes: unknown;
    };

const incorporarPreAnamneseSchema = salvarAnamneseSchema.extend({ secoes: secoesAnamneseSchema });
/** Composição interna, sem rota ou privilégio de banco. A execução deve usar o
 * contexto autenticado da mesma requisição; autorização e auditoria são do banco. */
/** Decifra e valida uma versão da anamnese. Também usada pela tela da ficha. */
export async function abrirAnamnese(
  pacienteId: string,
  registro: { paciente_id: string; registro_id: string; versao: number; conteudo: CampoCifrado },
  cifra: { decifrar(valor: CampoCifrado, aad: Aad): Promise<string> },
) {
  if (registro.paciente_id.toLowerCase() !== pacienteId) throw new Error();
  const aad: Aad = {
    tabela: 'cadastro.anamnese_versao',
    paciente_id: pacienteId,
    registro_id: registro.registro_id.toLowerCase(),
    versao: registro.versao,
    campo: 'conteudo',
    formato: 1,
  };
  const conteudo = await cifra.decifrar(registro.conteudo, aad);
  return { versao: registro.versao, secoes: validarSecoesAnamnese(JSON.parse(conteudo)) };
}

function confirmarPerguntas(
  secoes: readonly SecaoAnamnese[],
  anterior: readonly SecaoAnamnese[],
  roteiro: readonly SugestaoAnamnese[],
): boolean {
  for (const secao of anterior) {
    const editada = secoes.find(({ id }) => id === secao.id);
    for (const resposta of secao.respostas) {
      if (!resposta.pergunta) continue;
      const nova = editada?.respostas.find(({ campo }) => campo === resposta.campo);
      if (!mesmaPerguntaOrientada(nova?.pergunta, resposta.pergunta)) return false;
    }
  }
  return secoes.every((secao) => {
    const original = anterior.find(({ id }) => id === secao.id);
    return secao.respostas.every((resposta) => {
      if (!resposta.pergunta) return true;
      const registrada = original?.respostas.find(({ campo }) => campo === resposta.campo);
      if (registrada?.pergunta) return true; // A definição foi comparada acima.
      if (registrada && registrada.estado !== 'pendente') return false;
      if (
        (registrada || original?.camposEsperados.includes(resposta.campo)) &&
        resposta.estado !== 'informado'
      )
        return false;
      return roteiro.some(
        (sugestao) =>
          sugestao.secao === secao.id &&
          sugestao.campo === resposta.campo &&
          mesmaPerguntaOrientada(sugestao.pergunta, resposta.pergunta),
      );
    });
  });
}

function confirmarOrigens(
  editada: SecaoAnamnese,
  anterior: SecaoAnamnese | undefined,
  roteiro: readonly SugestaoAnamnese[],
): SecaoAnamnese {
  const respostas = new Map(anterior?.respostas.map((resposta) => [resposta.campo, resposta]));
  return {
    ...editada,
    respostas: editada.respostas.map(({ sugestao_etaria: solicitada, ...resposta }) => {
      const original = respostas.get(resposta.campo);
      const jaExistia = original || anterior?.camposEsperados.includes(resposta.campo);
      const novaSugestao =
        !jaExistia &&
        (resposta.pergunta || solicitada) &&
        roteiro.some(
          (pergunta) =>
            pergunta.sugestao_etaria &&
            pergunta.secao === editada.id &&
            pergunta.campo === resposta.campo &&
            mesmaPerguntaOrientada(pergunta.pergunta, resposta.pergunta),
        );
      const origemRoteiro =
        original?.sugestao_etaria || novaSugestao ? { sugestao_etaria: true as const } : {};
      if (
        secaoDePreAnamnese(editada.id) &&
        resposta.estado === 'informado' &&
        original?.estado === 'informado' &&
        original.origem_pre_anamnese &&
        resposta.valor === original.valor &&
        resposta.fonte === original.fonte &&
        resposta.data === original.data
      )
        return { ...resposta, ...origemRoteiro, origem_pre_anamnese: original.origem_pre_anamnese };
      // 2B: a referência ao relato do Portal só sobrevive se a entrada continuar intacta.
      if (
        editada.id === secaoRelatoPortal &&
        resposta.estado === 'informado' &&
        original?.estado === 'informado' &&
        original.origem_portal &&
        resposta.valor === original.valor &&
        resposta.fonte === original.fonte &&
        resposta.data === original.data
      )
        return { ...resposta, ...origemRoteiro, origem_portal: original.origem_portal };
      return { ...resposta, ...origemRoteiro };
    }),
  };
}

export async function operarAnamneseNativa(
  request: Request,
  comando: Comando,
  portas: {
    autorizar(request: Request): Promise<Autorizacao>;
    revalidar(request: Request): Promise<Autorizacao>;
    lerRoteiro?(): Promise<readonly string[]>;
    metadados(requestId: string): {
      key_id: string;
      emitido_em: string;
      expira_em: string;
      request_id: string;
    };
    cifra: {
      cifrar(valor: string, aad: Aad): Promise<CampoCifrado>;
      decifrar(valor: CampoCifrado, aad: Aad | AadNascimento): Promise<string>;
    };
    idempotencia: {
      calcularDigestIdempotencia(comandoLogico: string): Promise<string>;
    };
    atestador: {
      canonicalizar(valor: unknown): string;
      atestarEntrada(dados: unknown, entrada: Record<string, unknown>): Promise<unknown>;
    };
    executar(
      request: Request,
      transporte: {
        p_transporte: {
          entrada: Record<string, unknown>;
          entrada_canonica: string;
          dados_canonicos: string;
        };
      },
    ): Promise<unknown>;
  },
) {
  const requestId = crypto.randomUUID();
  const erro = (
    codigo:
      | 'entrada_invalida'
      | 'nao_autenticado'
      | 'sem_permissao'
      | 'conflito_versao'
      | 'conflito_idempotencia'
      | 'servico_indisponivel'
      | 'pendencia_externa',
  ) => ({ ok: false as const, erro: { codigo }, request_id: requestId });
  let iniciada = false;
  try {
    if (request.signal.aborted) return erro('servico_indisponivel');
    const paciente = uuidSchema.safeParse(comando.paciente_id);
    const gravar =
      comando.operacao === 'gravar' ||
      comando.operacao === 'incorporar_pre_anamnese' ||
      comando.operacao === 'incorporar_relato_portal';
    if (
      !paciente.success ||
      (!gravar && comando.operacao !== 'ler' && comando.operacao !== 'historico')
    )
      return erro('entrada_invalida');
    const pacienteId = paciente.data.toLowerCase();
    if (
      comando.operacao === 'historico' &&
      !consultarHistoricoAnamneseSchema.safeParse({ antes_versao: comando.antes_versao }).success
    )
      return erro('entrada_invalida');
    let secoes: ReturnType<typeof validarSecoesAnamnese> | undefined;
    let chaveIdempotencia: string | undefined;
    if (gravar) {
      const chave = chaveIdempotenciaSchema.safeParse(request.headers.get('x-chave-idempotencia'));
      if (!chave.success) return erro('entrada_invalida');
      chaveIdempotencia = chave.data;
      const esquema =
        comando.operacao === 'gravar' ? salvarAnamneseSchema : incorporarPreAnamneseSchema;
      const edicao = esquema.safeParse({
        versao_esperada: comando.versao_esperada,
        secoes: comando.secoes,
      });
      if (!edicao.success) return erro('entrada_invalida');
      secoes = edicao.data.secoes;
      if (new TextEncoder().encode(JSON.stringify(secoes)).length > 24_000)
        return erro('entrada_invalida');
    }
    const autorizacao = await portas.autorizar(request);
    if (autorizacao.estado !== 'autorizado') return erro(autorizacao.estado);
    if (request.signal.aborted) throw new Error();
    const identidade = {
      usuario_id: uuidSchema.parse(autorizacao.identidade.usuario_id).toLowerCase(),
      session_id: uuidSchema.parse(autorizacao.identidade.session_id).toLowerCase(),
    };
    if (request.headers.get('x-sessao')?.toLowerCase() !== identidade.session_id)
      return erro('nao_autenticado');
    const executarOperacao = async (
      entrada: Record<string, unknown> & { request_id: string },
      operacao: 'api.ler_anamnese' | 'api.gravar_anamnese',
    ) => {
      const id = entrada.request_id;
      const metadados = dadosAtestadoSchema.omit({ digest_entrada: true }).parse({
        ...portas.metadados(id),
        ...identidade,
        operacao,
      });
      if (metadados.request_id !== id) throw new Error();
      const prova = resultadoAtestacaoSchema.parse(
        await portas.atestador.atestarEntrada(metadados, entrada),
      );
      const dados = dadosAtestadoSchema.parse(JSON.parse(prova.dadosCanonicos));
      if (
        portas.atestador.canonicalizar(entrada) !== prova.entradaCanonica ||
        portas.atestador.canonicalizar(dados) !== prova.dadosCanonicos ||
        Object.entries(metadados).some(
          ([chave, valor]) => dados[chave as keyof typeof dados] !== valor,
        ) ||
        Object.entries(dados).some(
          ([chave, valor]) => prova.atestado[chave as keyof typeof dados] !== valor,
        )
      )
        throw new Error();
      if (request.signal.aborted) throw new Error();
      iniciada = operacao === 'api.gravar_anamnese';
      const resposta = respostaAnamnesePrivadaSchema.parse(
        await portas.executar(request, {
          p_transporte: {
            entrada: { ...entrada, atestado: prova.atestado },
            entrada_canonica: prova.entradaCanonica,
            dados_canonicos: prova.dadosCanonicos,
          },
        }),
      );
      if (request.signal.aborted || resposta.request_id !== id) throw new Error();
      return resposta;
    };
    const entrada: Record<string, unknown> & { request_id: string } = {
      request_id: requestId,
      paciente_id: pacienteId,
    };
    if (comando.operacao === 'historico' && comando.antes_versao !== undefined)
      entrada.antes_versao = comando.antes_versao;
    const faixaDaLeitura = async (nascimento: CampoCifrado | null | undefined) => {
      if (!nascimento) return null;
      return portas.cifra
        .decifrar(nascimento, {
          tabela: 'cadastro.paciente',
          registro_id: pacienteId,
          campo: 'data_nascimento',
          formato: nascimento.formato,
        })
        .then(
          (data) => faixaDaAnamnese(data),
          () => null,
        );
    };
    if (gravar && secoes) {
      const registroId = crypto.randomUUID();
      const aad: Aad = {
        tabela: 'cadastro.anamnese_versao',
        paciente_id: pacienteId,
        registro_id: registroId,
        versao: comando.versao_esperada + 1,
        campo: 'conteudo',
        formato: 1,
      };
      const digest = await portas.idempotencia.calcularDigestIdempotencia(
        portas.atestador.canonicalizar({
          paciente_id: pacienteId,
          versao_esperada: comando.versao_esperada,
          secoes,
        }),
      );
      if (!/^[A-Za-z0-9_-]{43}$/.test(digest)) throw new Error();
      if (comando.operacao === 'gravar') {
        const pedeOrigem = secoes.some((secao) =>
          secao.respostas.some((resposta) => resposta.sugestao_etaria),
        );
        const pedePergunta = secoes.some((secao) =>
          secao.respostas.some((resposta) => resposta.pergunta),
        );
        const anterior =
          comando.versao_esperada > 0 || pedeOrigem || pedePergunta
            ? await executarOperacao(
                { request_id: crypto.randomUUID(), paciente_id: pacienteId },
                'api.ler_anamnese',
              )
            : undefined;
        if (anterior && (!anterior.ok || anterior.pode_editar === false))
          return erro('sem_permissao');
        const versaoAtual = anterior?.dados?.versao ?? 0;
        if (versaoAtual < comando.versao_esperada) return erro('conflito_versao');
        // Para uma versão superada, a RPC resolve o replay ou o conflito.
        if (versaoAtual === comando.versao_esperada) {
          const versao = anterior?.dados
            ? await abrirAnamnese(pacienteId, anterior.dados, portas.cifra)
            : null;
          const originais = versao?.secoes ?? [];
          const temNovaPergunta =
            pedePergunta &&
            secoes.some((secao) =>
              secao.respostas.some(
                (resposta) =>
                  resposta.pergunta &&
                  !originais
                    .find(({ id }) => id === secao.id)
                    ?.respostas.some(({ campo, pergunta }) => campo === resposta.campo && pergunta),
              ),
            );
          const faixa =
            pedeOrigem || temNovaPergunta
              ? await faixaDaLeitura(anterior?.nascimento_cifrado)
              : null;
          const roteiro =
            ((pedeOrigem && faixa) || temNovaPergunta) && portas.lerRoteiro
              ? lerRoteiroAnamnese(await portas.lerRoteiro(), faixa)
              : [];
          if (!confirmarPerguntas(secoes, originais, roteiro)) return erro('entrada_invalida');
          secoes = secoes.map((secao) =>
            confirmarOrigens(
              secao,
              versao?.secoes.find((item) => item.id === secao.id),
              roteiro,
            ),
          );
        }
      }
      const conteudo = JSON.stringify(secoes);
      if (new TextEncoder().encode(conteudo).length > 24_000) return erro('entrada_invalida');
      Object.assign(entrada, {
        registro_id: registroId,
        chave_idempotencia: chaveIdempotencia,
        digest_idempotencia: digest,
        versao_esperada: comando.versao_esperada,
        conteudo: campoCifradoSchema.parse(await portas.cifra.cifrar(conteudo, aad)),
        aad,
      });
    }
    const resposta = await executarOperacao(
      entrada,
      gravar ? 'api.gravar_anamnese' : 'api.ler_anamnese',
    );
    if (!resposta.ok)
      return erro(
        resposta.erro.codigo === 'conflito'
          ? 'conflito_versao'
          : resposta.erro.codigo === 'conflito_idempotencia'
            ? 'conflito_idempotencia'
            : 'sem_permissao',
      );
    if (
      gravar &&
      (!resposta.dados ||
        (!resposta.repeticao && resposta.dados.registro_id !== entrada.registro_id) ||
        resposta.dados.versao !== comando.versao_esperada + 1)
    )
      throw new Error();
    let resultado = null;
    if (resposta.dados) {
      const registro = resposta.dados;
      if (
        registro.paciente_id.toLowerCase() !== pacienteId ||
        (comando.operacao === 'historico' &&
          comando.antes_versao !== undefined &&
          registro.versao >= comando.antes_versao)
      )
        throw new Error();
      if (
        comando.operacao === 'historico' &&
        (!registro.criado_por_usuario_id || !registro.criado_em)
      )
        throw new Error();
      resultado = {
        ...(await abrirAnamnese(pacienteId, registro, portas.cifra)),
        ...(comando.operacao === 'historico'
          ? { criado_por_usuario_id: registro.criado_por_usuario_id, criado_em: registro.criado_em }
          : {}),
      };
    }
    const faixa =
      comando.operacao === 'ler' && resposta.pode_editar !== false
        ? await faixaDaLeitura(resposta.nascimento_cifrado)
        : null;
    const atual = await portas.revalidar(request);
    if (
      request.signal.aborted ||
      atual.estado !== 'autorizado' ||
      atual.identidade.usuario_id.toLowerCase() !== identidade.usuario_id ||
      atual.identidade.session_id.toLowerCase() !== identidade.session_id
    )
      return erro(iniciada ? 'pendencia_externa' : 'nao_autenticado');
    return {
      ok: true as const,
      dados: resultado,
      ...(faixa ? { faixa } : {}),
      request_id: requestId,
      ...(comando.operacao === 'ler' && resposta.pode_editar !== undefined
        ? { pode_editar: resposta.pode_editar }
        : {}),
    };
  } catch {
    return erro(iniciada ? 'pendencia_externa' : 'servico_indisponivel');
  }
}
