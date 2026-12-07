-- Agenda a expiração dos pedidos de remarcação sem resposta (20261215450000) na mesma cadência
-- da varredura dos avisos no aparelho (#301, a cada 15 minutos). Separada da anterior porque o
-- pg_cron só existe no Supabase; as provas locais aplicam a migration anterior e chamam a função.
-- Reversão: select cron.unschedule('ffcm-remarcacao-sem-resposta').
select cron.schedule('ffcm-remarcacao-sem-resposta', '*/15 * * * *', 'select operacao.remarcacoes_expirar()');
