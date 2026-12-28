import assert from 'node:assert/strict';

export type SqlLocal = (texto: string) => string;
const caminhoDespacho = '/functions/v1/agenda-google/espelho-envio';
const destinoFicticio = `https://agenda-ficticia.example.test${caminhoDespacho}`;
export const chaveDespacho = 'chave-ficticia-espelho-cron-integrado-2026';

export function prepararCronLocal(sql: SqlLocal) {
  assert.equal(
    sql(`begin;
      select count(*) from cron.job where jobname='ffcm-agenda-google-espelho'
        and command='select operacao.agenda_espelho_disparar()' and active;
      rollback;`),
    '1',
  );
  assert.equal(sql("select cron.unschedule('ffcm-agenda-google-espelho');"), 't');
  sql(`begin;
    select vault.create_secret('${destinoFicticio}','ffcmapp.agenda_espelho.despacho_url','fixture local fictícia');
    select vault.create_secret('${chaveDespacho}','ffcmapp.agenda_espelho.despacho_chave','fixture local fictícia');
    commit;`);
}

export async function dispararCronLocal(
  sql: SqlLocal,
  edge: string,
  chave: 'cron' | 'ausente' | 'incorreta' = 'cron',
  enviar: typeof fetch = fetch,
) {
  assert.match(edge, /^http:\/\/127\.0\.0\.1:554(?:26|46|66|86)$/);
  // sql só retorna depois do rollback. O pg_net nunca recebe um commit da fila.
  const bruto = sql(`begin isolation level read committed;
    select operacao.agenda_espelho_disparar();
    select json_build_object(
      'pedido',(select json_build_object('method',q.method,'url',q.url,'headers',q.headers,'body',convert_from(q.body,'UTF8'))
        from net.http_request_queue q where q.id=(select requisicao from operacao.agenda_espelho_despacho)),
      'falhou', exists(select from operacao.agenda_espelho_despacho where
        resultado in ('cron_falhou','cron_sem_configuracao') and resultado_em>=transaction_timestamp()));
    rollback;`);
  const { pedido, falhou } = JSON.parse(bruto) as {
    pedido: { method: string; url: string; headers: Record<string, string>; body: string } | null;
    falhou: boolean;
  };
  assert.equal(falhou, false, 'cron local preparou a rodada sem erro');
  if (!pedido) return null;
  const headers = new Headers(pedido.headers);
  assert.ok(
    pedido.url === destinoFicticio &&
      pedido.method === 'POST' &&
      pedido.body === '{}' &&
      headers.get('content-type') === 'application/json' &&
      headers.get('x-ffcm-despacho') === chaveDespacho,
    'envelope local do cron inesperado',
  );
  if (chave === 'ausente') headers.delete('x-ffcm-despacho');
  if (chave === 'incorreta') headers.set('x-ffcm-despacho', 'chave-ficticia-incorreta');
  return enviar(edge + caminhoDespacho, {
    method: pedido.method,
    headers,
    body: pedido.body,
    redirect: 'error',
    signal: AbortSignal.timeout(35_000),
  });
}
