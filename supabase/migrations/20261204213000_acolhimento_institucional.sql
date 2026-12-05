begin;

-- Preserva o contrato textual do FR-041 para todas as outras chaves públicas.
-- Somente os quatro lugares da galeria ganham a representação atômica de lista.
alter table identidade.configuracao_sistema
  drop constraint configuracao_sistema_publica_texto_chk,
  add constraint configuracao_sistema_publica_texto_chk check ((
    exposicao <> 'publica'
    or (tipo = 'texto' and jsonb_typeof(valor) = 'string' and length(valor #>> '{}') <= 600)
    or (chave ~ '^ffcm[.]acolhimento[.]equipe[.][1-4]$'
      and tipo = 'lista' and jsonb_typeof(valor) = 'array')
  ) is true);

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

-- Barreira do banco para a mesma forma simples do retrato da Ficha. A lista contém
-- exclusivamente a ficha institucional e os blocos de base64 do único quadro VP8.
create function identidade.retrato_acolhimento_valido(p_valor jsonb) returns boolean
language plpgsql immutable strict security invoker set search_path = '' as $$
declare
  base64 text;
  bytes bytea;
  tamanho integer;
  bloco bigint;
  quadro integer;
begin
  select string_agg(parte, '' order by ordem) into base64
    from jsonb_array_elements_text(p_valor) with ordinality item(parte, ordem)
    where ordem > 4;
  if base64 is null or length(base64) > 9200 or base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then return false; end if;
  bytes := decode(base64, 'base64');
  tamanho := length(bytes);
  if tamanho < 30 or translate(encode(bytes, 'base64'), E'\n', '') <> base64
    or substring(bytes from 1 for 4) <> decode('52494646','hex')
    or substring(bytes from 9 for 8) <> decode('5745425056503820','hex')
    or substring(bytes from 24 for 3) <> decode('9d012a','hex') then return false; end if;
  if get_byte(bytes, 4) + (get_byte(bytes, 5) << 8) + (get_byte(bytes, 6) << 16) + (get_byte(bytes, 7)::bigint << 24)
    <> tamanho - 8 then return false; end if;
  bloco := get_byte(bytes, 16) + (get_byte(bytes, 17) << 8) + (get_byte(bytes, 18) << 16) + (get_byte(bytes, 19)::bigint << 24);
  quadro := get_byte(bytes, 20) + (get_byte(bytes, 21) << 8) + (get_byte(bytes, 22) << 16);
  return bloco >= 10 and 20 + bloco + bloco % 2 = tamanho
    and (bloco % 2 = 0 or get_byte(bytes, tamanho - 1) = 0)
    and (quadro & 17) = 16 and (quadro >> 5) between 1 and bloco - 10
    and ((get_byte(bytes, 26) + (get_byte(bytes, 27) << 8)) & 16383) between 1 and 512
    and ((get_byte(bytes, 28) + (get_byte(bytes, 29) << 8)) & 16383) between 1 and 512;
exception when invalid_parameter_value or invalid_text_representation then
  return false;
end
$$;
revoke all on function identidade.retrato_acolhimento_valido(jsonb) from public, anon, authenticated, service_role;
grant execute on function identidade.retrato_acolhimento_valido(jsonb) to ffcmapp_configuracao_sistema_owner;

-- Uma gravação versionada troca, ou retira, toda a publicação. Nenhuma chave de paciente
-- ou referência a arquivos de outro domínio participa. No catálogo as 46 partes da foto
-- usam o limite existente de 200 caracteres por item.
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
      and identidade.retrato_acolhimento_valido(valor)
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
