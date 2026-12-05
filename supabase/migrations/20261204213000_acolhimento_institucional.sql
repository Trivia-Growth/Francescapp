begin;

-- A exposição 'publica' do FR-041 é exclusiva de sessões autenticadas. O catálogo
-- continua escrito pela RPC administrativa existente, com autoria e versão por linha.
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values
  (gen_random_uuid(), 'ffcm.acolhimento.faixa.titulo', '""', 'texto',
    'Acolhimento · título da faixa', 'Título institucional exibido junto ao texto da faixa.', 'publica'),
  (gen_random_uuid(), 'ffcm.acolhimento.faixa.texto', '""', 'texto',
    'Acolhimento · texto da faixa', 'Apresentação institucional para as contas da equipe e da família.', 'publica');

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
select gen_random_uuid(), format('ffcm.acolhimento.etapa.%s.%s', etapa, campo),
  '""', 'texto', format('Acolhimento · etapa %s · %s', etapa, campo),
  'A etapa aparece quando o título está preenchido.', 'publica'
from generate_series(1, 5) etapa cross join unnest(array['titulo', 'texto']) campo;

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
select gen_random_uuid(), format('ffcm.acolhimento.equipe.%s', posicao),
  '["retirado"]', 'lista', format('Acolhimento · integrante %s', posicao),
  'Retrato institucional para usuários autenticados. Publique com autorização voluntária do integrante.', 'publica'
from generate_series(1, 4) posicao;

-- Uma gravação versionada troca, ou retira, toda a publicação. Nenhuma chave de paciente
-- ou referência a arquivos de outro domínio participa. No catálogo as 46 partes da foto
-- usam o limite existente de 200 caracteres por item; a entrada HTTP valida o WebP.
alter table identidade.configuracao_sistema add constraint acolhimento_equipe_publicacao_chk
check (
  chave not like 'ffcm.acolhimento.equipe.%' or
  case when jsonb_typeof(valor) <> 'array' then false
    when valor = '["retirado"]' then true
    else (
      jsonb_array_length(valor) between 5 and 50
      and valor->>0 = 'autorizacao_externa_confirmada'
      and length(btrim(valor->>1)) between 1 and 100 and valor->>1 !~* '\[edilaine[[:space:]]*:'
      and length(btrim(valor->>2)) between 1 and 100 and valor->>2 !~* '\[edilaine[[:space:]]*:'
      and valor->>3 ~ '^[1-4]$'
      and not jsonb_path_exists(valor, '$[4 to last] ? (!(@ like_regex "^[A-Za-z0-9+/=]{1,200}$"))')
      and atualizado_por_usuario_id is not null
    ) is true
  end
);

alter policy regras_configuracao_publica on identidade.configuracao_sistema using (
  exposicao = 'publica' and case
    when chave like 'ffcm.acolhimento.equipe.%' then valor->>0 = 'autorizacao_externa_confirmada'
    when chave like 'ffcm.acolhimento.%' then
      valor #>> '{}' ~ '[^[:space:]]' and valor #>> '{}' !~* '\[edilaine[[:space:]]*:'
    else true
  end
);

-- Complementa o evento genérico da RPC. A data e a autoria são as do banco.
-- O evento leva só o identificador do ajuste. O conteúdo do retrato fica fora do log.
create function identidade.auditar_acolhimento_equipe() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), new.atualizado_por_usuario_id,
      case when new.valor = '["retirado"]' then 'api.acolhimento_retirar_integrante'
        else 'api.acolhimento_publicar_integrante' end,
      'configuracao_sistema', new.id, 'permitido', gen_random_uuid());
  return null;
end
$$;
revoke all on function identidade.auditar_acolhimento_equipe() from public, anon, authenticated, service_role;
create trigger auditar_acolhimento_equipe
after update of valor on identidade.configuracao_sistema
for each row when (new.chave like 'ffcm.acolhimento.equipe.%' and (new.valor <> '["retirado"]' or old.valor <> new.valor))
execute function identidade.auditar_acolhimento_equipe();

commit;
