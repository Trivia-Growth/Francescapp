#!/bin/sh
# Orca 27 · corrida entre a ativação pelo código e a admissão de uma sessão de senha aberta
# antes dele: a ativação segura a linha da conta; a admissão concorrente tem de esperar e
# recusar (nunca admitir a sessão anterior). Duas sessões reais do PostgreSQL. Dados fictícios.
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
temporario=$(mktemp -d "${TMPDIR:-/tmp}/ffcm-barreira.XXXXXXXX")
iniciado=0
limpar() {
  if [ "$iniciado" = 1 ]; then pg_ctl -D "$temporario/data" -m immediate -w stop >/dev/null; fi
  rm -r -- "$temporario"
}
trap limpar EXIT HUP INT TERM
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
initdb -D "$temporario/data" -U cadeia_fixture --no-instructions --auth=trust >/dev/null
pg_ctl -D "$temporario/data" -t 30 -o "-k $temporario -p 5432 -c listen_addresses= -c unix_socket_permissions=0700 -c shared_preload_libraries=pg_cron -c cron.database_name=ffcm_cadeia_local -c cron.launch_active_jobs=off" -l "$temporario/postgres.log" start >/dev/null
iniciado=1
createdb -h "$temporario" -p 5432 -U cadeia_fixture ffcm_cadeia_local
sql() { psql -X -h "$temporario" -p 5432 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -At "$@"; }
sql -f "$projeto/supabase/tests/barreira_pre_codigo_local.sql" >/dev/null
conta=47000000-0000-4000-8000-000000000002
# A: ativa pelo código e segura a linha por 2 s antes do commit.
sql >"$temporario/a.out" 2>&1 <<SQL &
begin;
select public.acessos_claims_fixture('$conta', '47000000-0000-4000-8000-00000000000b', 'otp');
set local role authenticated;
select api.confirmar_email_acesso_interno_nativo(gen_random_uuid())->>'ok';
reset role;
select pg_sleep(3);
commit;
SQL
ativacao=$!
sleep 1
# B: no meio da ativação, a sessão de senha anterior ao código tenta ser admitida. Ela precisa
# ESPERAR a ativação (trava da linha da conta) e então ler a barreira já gravada; sem a trava,
# barreira e estado podiam sair de versões diferentes da linha (corrida da revisão de 05/12).
sql >"$temporario/b.out" 2>&1 <<SQL &
begin;
select public.acessos_claims_fixture('$conta', '47000000-0000-4000-8000-00000000000a', 'password');
set local role authenticated;
select coalesce(api.admitir_sessao_interna_nativa(gen_random_uuid())::text, 'NULA');
commit;
SQL
admitindo=$!
# Observa a espera de B na trava enquanto A ainda não terminou (sincronização, não tempo).
esperou=0
for _ in $(seq 1 40); do
  if [ "$(sql -c "select count(*) from pg_stat_activity where wait_event_type='Lock' and query like '%admitir_sessao_interna_nativa%' and pid<>pg_backend_pid()")" -ge 1 ]; then
    kill -0 "$ativacao" 2>/dev/null && esperou=1
    break
  fi
  sleep 0.05
done
wait "$admitindo"
wait "$ativacao"
[ "$esperou" = 1 ] || { echo 'BARREIRA_ADMISSAO_NAO_ESPEROU_A_ATIVACAO' >&2; exit 1; }
admissao=$(grep -v '^$' "$temporario/b.out" | tail -1)
grep -qx true "$temporario/a.out" || { cat "$temporario/a.out" >&2; echo 'BARREIRA_ATIVACAO_FALHOU' >&2; exit 1; }
[ "$admissao" = NULA ] || { echo "BARREIRA_CORRIDA_ADMITIU: $admissao" >&2; exit 1; }
[ "$(sql -c "select count(*) from auditoria.evento where ator_usuario_id='$conta' and acao='admitir_sessao_gerenciada' and resultado='negado'")" -ge 1 ] ||
  { echo 'BARREIRA_RECUSA_SEM_AUDITORIA' >&2; exit 1; }
[ "$(sql -c "select count(*) from identidade.sessao where usuario_id='$conta'")" = 0 ] ||
  { echo 'BARREIRA_CORRIDA_SESSAO_CRIADA' >&2; exit 1; }
[ "$(sql -c "select g.estado || ':' || (a.ativado_em is not null) from identidade.acesso_gerenciado g join identidade.ativacao_acesso_interno a using (operacao_id) where g.usuario_id='$conta'")" = 'ativo:true' ] ||
  { echo 'BARREIRA_ESTADO_INESPERADO' >&2; exit 1; }
echo 'BARREIRA_PRE_CODIGO_CORRIDA_OK'
