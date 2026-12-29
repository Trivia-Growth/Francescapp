import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const rotuloPedido = 'com.francescapp.agenda.pedido';
export const idLongo = /^[a-f0-9]{64}$/;
export const rotuloProjeto = 'com.supabase.cli.project';
export const rotuloWorkdir = 'com.supabase.cli.workdir';
const nomeVolume = /^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/;
const arquivoPedido = /^docker-[a-f0-9-]+\.(pendente|concluido)$/;

export const agoraNanos = () =>
  execFileSync('/usr/bin/date', ['+%s%N'], { encoding: 'utf8' }).trim();

function pendentes(recibo) {
  return readdirSync(recibo).filter(
    (arquivo) => arquivo.endsWith('.pendente') && arquivoPedido.test(arquivo),
  );
}

function fechar(recibo, arquivo, registro) {
  const temporario = join(recibo, `docker-${randomUUID()}.tmp`);
  writeFileSync(temporario, `${JSON.stringify(registro)}\n`, {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  });
  renameSync(temporario, join(recibo, arquivo));
  renameSync(join(recibo, arquivo), join(recibo, arquivo.replace(/\.pendente$/, '.concluido')));
}

export function rastrearPedido(
  recibo,
  descricao,
  executar,
  { confirmar = () => ({}), relogio = agoraNanos } = {},
) {
  // O chamador detém o flock das mutações. Um pedido perdido cerca quaisquer mutações futuras.
  assert.equal(pendentes(recibo).length, 0, 'pedido anterior sem conclusão comprovada');
  const pedido = randomUUID();
  const arquivo = `docker-${pedido}.pendente`;
  const registro = { ...descricao, pedido, inicio: relogio() };
  assert.match(registro.inicio, /^\d{19}$/);
  writeFileSync(join(recibo, arquivo), `${JSON.stringify(registro)}\n`, {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  });
  const saida = executar(pedido);
  if (saida.status === 0) {
    fechar(recibo, arquivo, {
      ...registro,
      ...confirmar(saida),
      status: 0,
      resultado: 'resposta-confirmada',
    });
  } else if (
    saida.status === 1 &&
    descricao.tipo === 'container' &&
    ['start', 'stop', 'rm'].includes(descricao.operacao) &&
    idLongo.test(descricao.alvo) &&
    saida.stderr?.trim() === `Error response from daemon: No such container: ${descricao.alvo}`
  ) {
    fechar(recibo, arquivo, { ...registro, status: 1, resultado: 'daemon-recusou-alvo-ausente' });
  } else if (saida.pid === 0 && ['ENOENT', 'EACCES'].includes(saida.error?.code)) {
    fechar(recibo, arquivo, { ...registro, resultado: 'cliente-nao-iniciado' });
  }
  return saida.status ?? 1;
}

export function lerEventos(saida) {
  return saida
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((linha) => {
      const [tempo, mensagem] = linha.split('\t', 2);
      assert.match(tempo, /^\d{19}$/);
      const { Type, Action, Actor } = JSON.parse(mensagem);
      const acao = Action.split(': ', 1)[0];
      const attrs = Actor.Attributes ?? {};
      return {
        tempo,
        tipo: Type,
        acao,
        id: Actor.ID,
        nome: attrs.name,
        pedido: attrs[rotuloPedido],
        projeto: attrs[rotuloProjeto],
        workdir: attrs[rotuloWorkdir],
        execId: attrs.execID,
        exitCode: attrs.exitCode,
      };
    });
}

function comprovar(registro, eventos, inventario, conferirRotulo) {
  const { tipo, operacao, alvo, projeto, workdir, pedido } = registro;
  const criacao = operacao === 'create' || operacao === 'run';
  const idValido = tipo === 'volume' ? nomeVolume : idLongo;
  const doClone = eventos.filter(
    (e) =>
      e.tipo === tipo &&
      idValido.test(e.id) &&
      /^\d{19}$/.test(e.tempo) &&
      e.tempo > registro.inicio &&
      (tipo !== 'container' || (e.projeto === projeto && e.workdir === workdir)),
  );
  const presentes = new Set(inventario);
  const presente = (id) => presentes.has(`${tipo} ${id}`);
  const unica = (lista, acao) => {
    const matches = lista.filter((e) => e.acao === acao);
    return matches.length === 1 ? matches[0] : undefined;
  };

  if (criacao) {
    const correlacionados = doClone.filter((e) => {
      if (tipo === 'container') return e.pedido === pedido;
      return tipo === 'volume' ? e.id === alvo : e.nome === alvo;
    });
    const criado = unica(correlacionados, 'create');
    if (!criado) return;
    if (tipo !== 'container' && (!presente(criado.id) || !conferirRotulo(tipo, criado.id, pedido)))
      return;
    if (operacao === 'create' && presente(criado.id)) return { evento: criado, criado: criado.id };
    if (operacao !== 'run') return;
    const seguintes = correlacionados.filter((e) => e.id === criado.id && e.tempo > criado.tempo);
    if (registro.destacado) {
      const iniciado = unica(seguintes, 'start');
      if (iniciado && presente(criado.id)) return { evento: iniciado, criado: criado.id };
      return;
    }
    const encerrou = unica(seguintes, 'die');
    if (!encerrou || !/^\d+$/.test(encerrou.exitCode)) return;
    if (!registro.autoRemove && presente(criado.id)) return { evento: encerrou, criado: criado.id };
    const removido = unica(seguintes, 'destroy');
    if (registro.autoRemove && removido?.tempo > encerrou.tempo && !presente(criado.id)) {
      return { evento: removido, saidaJob: encerrou.exitCode, criado: criado.id };
    }
    return;
  }

  const exatos = doClone.filter((e) => e.id === alvo);
  if (operacao === 'exec') {
    const criou = unica(exatos, 'exec_create');
    if (!criou || !idLongo.test(criou.execId) || !presente(alvo)) return;
    const terminou = unica(
      exatos.filter((e) => e.execId === criou.execId && e.tempo > criou.tempo),
      'exec_die',
    );
    if (terminou && /^\d+$/.test(terminou.exitCode)) return { evento: terminou };
    return;
  }
  const acao = { start: 'start', stop: 'stop', rm: 'destroy', cp: 'extract-to-dir' }[operacao];
  const evento = unica(exatos, acao);
  if (evento && (operacao === 'rm' ? !presente(alvo) : presente(alvo))) return { evento };
}

function lerCancelamento(recibo) {
  const arquivo = join(recibo, 'cancelamento-atestado.json');
  if (!existsSync(arquivo)) return undefined;
  const { pedido, execId, alvo, eventoInicio } = JSON.parse(readFileSync(arquivo, 'utf8'));
  const hup = readFileSync(join(recibo, 'cancelamento-hup'), 'utf8').trim();
  assert.equal(readFileSync(join(recibo, 'saida-runner'), 'utf8').trim(), '129');
  assert.match(pedido, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  assert.match(execId, idLongo);
  assert.match(alvo, idLongo);
  assert.match(eventoInicio, /^\d{19}$/);
  assert.match(hup, /^\d{19}$/);
  assert.ok(eventoInicio < hup, 'o HUP precisa seguir o início observado do exec');
  return { pedido, execId, alvo, hup };
}

function cancelamentoConfirmado(registro, cancelamento) {
  const { evento } = registro;
  return (
    registro.resultado === 'evento-confirmado' &&
    registro.operacao === 'exec' &&
    registro.tipo === 'container' &&
    registro.pedido === cancelamento.pedido &&
    registro.alvo === cancelamento.alvo &&
    evento?.acao === 'exec_die' &&
    evento.tipo === 'container' &&
    evento.id === cancelamento.alvo &&
    evento.execId === cancelamento.execId &&
    evento.projeto === registro.projeto &&
    evento.workdir === registro.workdir &&
    /^\d+$/.test(evento.exitCode) &&
    /^\d{19}$/.test(evento.tempo) &&
    evento.tempo > cancelamento.hup
  );
}

export function conciliarPedidos(
  recibo,
  { projeto, workdir, eventos, inventario, conferirRotulo },
) {
  const cancelamento = lerCancelamento(recibo);
  const arquivos = pendentes(recibo);
  assert.ok(arquivos.length <= 1, 'edição concorrente do diário Docker');
  for (const arquivo of arquivos) {
    const registro = JSON.parse(readFileSync(join(recibo, arquivo), 'utf8'));
    assert.equal(registro.pedido, arquivo.slice(7, -9));
    assert.equal(registro.projeto, projeto);
    assert.equal(registro.workdir, workdir);
    assert.ok(['container', 'network', 'volume'].includes(registro.tipo));
    assert.match(registro.inicio, /^\d{19}$/);
    if (registro.resultado) {
      assert.ok(
        [
          'resposta-confirmada',
          'daemon-recusou-alvo-ausente',
          'cliente-nao-iniciado',
          'evento-confirmado',
        ].includes(registro.resultado),
      );
      if (
        cancelamento?.pedido === registro.pedido &&
        !cancelamentoConfirmado(registro, cancelamento)
      )
        return false;
      renameSync(join(recibo, arquivo), join(recibo, arquivo.replace(/\.pendente$/, '.concluido')));
      continue;
    }
    const evidencia = comprovar(registro, eventos(registro), inventario, conferirRotulo);
    if (!evidencia) return false;
    const concluido = { ...registro, ...evidencia, resultado: 'evento-confirmado' };
    if (
      cancelamento?.pedido === registro.pedido &&
      !cancelamentoConfirmado(concluido, cancelamento)
    )
      return false;
    fechar(recibo, arquivo, concluido);
  }
  if (cancelamento) {
    const concluido = join(recibo, `docker-${cancelamento.pedido}.concluido`);
    if (!existsSync(concluido)) return false;
    const registro = JSON.parse(readFileSync(concluido, 'utf8'));
    if (
      registro.projeto !== projeto ||
      registro.workdir !== workdir ||
      !cancelamentoConfirmado(registro, cancelamento)
    )
      return false;
    const arquivo = join(recibo, 'cancelamento-conciliado.json');
    const evidencia = { ...cancelamento, execDie: registro.evento.tempo };
    if (existsSync(arquivo)) assert.deepEqual(JSON.parse(readFileSync(arquivo, 'utf8')), evidencia);
    else
      writeFileSync(arquivo, `${JSON.stringify(evidencia)}\n`, {
        flag: 'wx',
        mode: 0o600,
        flush: true,
      });
  }
  return true;
}

export function recursosCriados(recibo) {
  const linhas = [];
  for (const arquivo of readdirSync(recibo)) {
    if (!arquivoPedido.test(arquivo) || !arquivo.endsWith('.concluido')) continue;
    const { tipo, criado, id } = JSON.parse(readFileSync(join(recibo, arquivo), 'utf8'));
    if (criado === undefined && id === undefined) continue;
    const recurso = tipo ?? 'container';
    assert.ok(['container', 'network', 'volume'].includes(recurso));
    assert.match(criado ?? id, recurso === 'volume' ? nomeVolume : idLongo);
    linhas.push(`${recurso} ${criado ?? id}`);
  }
  return linhas;
}
