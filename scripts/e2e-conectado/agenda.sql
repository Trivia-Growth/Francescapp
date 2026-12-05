-- Fixture fictícia da agenda Google para o e2e:conectado (aplicada depois da fixture da sessão e
-- do cofre fictício da pilha local). Interruptor e domínio da agenda, e as credenciais OAuth do
-- cliente como segredos de integração no Vault, todos fictícios. O "Google" é o stub local.
begin;
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao) values
  (gen_random_uuid(), 'ffcm.agenda_google.ativa', 'true', 'booleano', 'Agenda Google (fixture local)', 'servidor'),
  (gen_random_uuid(), 'ffcm.agenda_google.dominio_workspace', '"example.test"', 'texto', 'Domínio da agenda (fixture local)', 'servidor')
on conflict (chave) do update set valor = excluded.valor;
insert into identidade.referencias_integracao_vault (referencia, formato) values
  ('ffcmapp.integracao.google_calendar_client_id', 'token'),
  ('ffcmapp.integracao.google_calendar_client_secret', 'token')
on conflict (referencia) do update set ativa = true;
select vault.create_secret(valor, nome, 'fixture local fictícia')
from (values
  ('cliente-ficticio.apps.googleusercontent.com', 'ffcmapp.integracao.google_calendar_client_id'),
  ('segredo-ficticio-do-cliente', 'ffcmapp.integracao.google_calendar_client_secret')) f(valor, nome)
where not exists (select 1 from vault.secrets s where s.name = f.nome);
commit;
