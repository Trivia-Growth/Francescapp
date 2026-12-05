import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  caminhoBuscaGlobal,
  respostaBuscaSchema,
} from '../../packages/contracts/src/busca-global.ts';
import { sessaoNativaSchema } from '../../packages/contracts/src/identidade.ts';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { cookiesDaSessao, criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
const projeto = process.env.FFCM_PILHA_PROJETO;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_J14_CAPTURAS;
assert.ok(supabaseUrl && porta && projeto && anon && segredoJwt && saida);
assert.match(supabaseUrl, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const ambiente = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const documento = '44000000-0000-4000-8000-000000000031';
const documentoInterno = '44000000-0000-4000-8000-000000000032';
const redeId = '44000000-0000-4000-8000-000000000033';
const nomeCaso = 'Auróra Fictícia';
const titulo = 'Plano Aurora publicado';
const compromissoPublicado = crypto.randomUUID();
const compromissoInterno = crypto.randomUUID();
const compromissoEncerrado = crypto.randomUUID();
const operacaoFinanceiro = crypto.randomUUID();
const emailFinanceiro = 'pessoa-ficticia-3@example.test';
const senhaFinanceiro = 'Senha-ficticia-da-prova-J14!';
// 02h UTC pertence ao dia anterior em São Paulo.
const dataUtc = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const inicioCompromisso = new Date(`${dataUtc}T02:00:00Z`);
const diaCompromisso = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
}).format(inicioCompromisso);

const sql = (entrada: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${projeto}`,
      'psql',
      '-XAtq',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: entrada, encoding: 'utf8' },
  ).trim();
const literal = (valor: string) => `'${valor.replaceAll("'", "''")}'`;
const chave = (referencia: string) =>
  new Uint8Array(
    Buffer.from(
      sql(
        `select decrypted_secret from vault.decrypted_secrets where name = ${literal(referencia)}`,
      ),
      'base64',
    ),
  );
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const nome = async (id: string, valor: string) =>
  literal(
    JSON.stringify(
      await cifra.cifrar(valor, {
        tabela: 'cadastro.paciente',
        registro_id: id,
        campo: 'nome',
        formato: 1,
      }),
    ),
  );
const cifrarRegistro = async (
  tabela: 'cadastro.documento_caso_versao' | 'cadastro.rede_cuidado_versao',
  id: string,
  entrada: unknown,
) =>
  literal(
    JSON.stringify(
      await cifra.cifrar(JSON.stringify(entrada), {
        tabela,
        paciente_id: caso,
        registro_id: id,
        versao: 1,
        campo: 'conteudo',
        formato: 1,
      }),
    ),
  );
const documentos = await Promise.all(
  [
    [documento, titulo],
    [documentoInterno, 'Aurora registro interno'],
  ].map(async ([id, nome_visivel]) => {
    assert.ok(id && nome_visivel);
    return [
      id,
      await cifrarRegistro('cadastro.documento_caso_versao', id, {
        nome_visivel,
        drive_file_id: 'arquivo-ficticio',
      }),
    ] as const;
  }),
);
const rede = await cifrarRegistro('cadastro.rede_cuidado_versao', redeId, [
  {
    id: 'pessoa-ficticia',
    nome: 'Aurora da Rede',
    vinculos: ['cuidador'],
    contato: null,
    observacao: null,
  },
]);
const nomes = await Promise.all([nome(caso, nomeCaso), nome(outroCaso, 'Marina Sem Vínculo')]);
const emailConcessao = literal(
  JSON.stringify(
    await cifra.cifrar(emailFinanceiro, {
      tabela: 'identidade.concessao_equipe',
      registro_id: operacaoFinanceiro,
      campo: 'email',
      formato: 1,
    }),
  ),
);
const motivoConcessao = literal(
  JSON.stringify(
    await cifra.cifrar('Prova de acesso do Financeiro', {
      tabela: 'identidade.concessao_equipe',
      registro_id: operacaoFinanceiro,
      campo: 'motivo',
      formato: 1,
    }),
  ),
);

sql(`
begin;
do $$ begin
  if not has_function_privilege('ffcmapp_busca_owner','operacao.compromissos_busca_familia(integer)','EXECUTE')
    or has_function_privilege('anon','operacao.compromissos_busca_familia(integer)','EXECUTE')
    or has_function_privilege('authenticated','operacao.compromissos_busca_familia(integer)','EXECUTE')
    or has_function_privilege('service_role','operacao.compromissos_busca_familia(integer)','EXECUTE') then
    raise exception 'GRANT_PROJECAO_FAMILIAR_INCORRETO';
  end if;
end $$;
set local session_replication_role = replica;
update cadastro.paciente set nome_cifrado=${nomes[0]} where id='${caso}';
update cadastro.paciente set nome_cifrado=${nomes[1]} where id='${outroCaso}';
set local session_replication_role = origin;
update identidade.sessao set encerrada_em = null where session_id = '${sessao(4)}';
update public.usuario set ativo = true, perfil = 'financeiro' where id = '${pessoa(5)}';
update identidade.concessao_equipe set perfil = 'financeiro' where usuario_id = '${pessoa(5)}';
-- Conta gerenciada ativa. A prova abre a sessão por senha no Auth e usa a admissão interna real.
delete from auth.identities where user_id='${pessoa(3)}';
update auth.users set encrypted_password=extensions.crypt(${literal(senhaFinanceiro)},extensions.gen_salt('bf')),
  raw_app_meta_data=jsonb_build_object('provider','email','providers',array['email'],
    'ffcm_provisionamento_id','${operacaoFinanceiro}') where id='${pessoa(3)}';
insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at)
  select id::text,id,jsonb_build_object('sub',id,'email',email,'email_verified',true),'email',now(),now()
  from auth.users where id='${pessoa(3)}';
insert into public.usuario(id,perfil,ativo) values('${pessoa(3)}','financeiro',true);
insert into identidade.concessao_equipe
  (id,usuario_id,perfil,metodo,estado,email_cifrado,email_hmac,motivo_cifrado,criada_em,vinculada_em)
  values('${operacaoFinanceiro}','${pessoa(3)}','financeiro','interno','vinculada',${emailConcessao},
    identidade.email_auth_hmac_nativo('${pessoa(3)}'),${motivoConcessao},now()-interval '1 minute',now());
insert into identidade.acesso_gerenciado
  (operacao_id,usuario_id,concessao_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,
   funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  values('${operacaoFinanceiro}','${pessoa(3)}','${operacaoFinanceiro}','{}','{}','{}',
    identidade.email_auth_hmac_nativo('${pessoa(3)}'),'financeiro','interno','ativo',
    '${pessoa(1)}','j14-financeiro-interno',repeat('a',43));
insert into cadastro.compromisso_caso(id,paciente_id,criado_por_usuario_id)
 values('${compromissoEncerrado}','${caso}','${pessoa(1)}');
insert into cadastro.compromisso_caso_versao
 (id,compromisso_id,paciente_id,versao,tipo,profissional_usuario_id,inicio,fim,modalidade,
  audiencia,situacao,autor_usuario_id)
 values(gen_random_uuid(),'${compromissoEncerrado}','${caso}',1,'sessao','${pessoa(2)}',
   now()-interval '25 hours',now()-interval '1 day','presencial','equipe_e_familia','previsto','${pessoa(1)}');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),paciente_id,'${pessoa(4)}','${pessoa(1)}',motivo_concessao_cifrado
  from cadastro.acesso_paciente where paciente_id='${caso}' and usuario_id='${pessoa(2)}';
-- A mesma responsabilidade de caso usada na prova conectada da J1.
insert into auditoria.evento (id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  values ('45000000-0000-4000-8000-000000000031','${pessoa(1)}','api.editar_paciente',
    'paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso
  (id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  values (gen_random_uuid(),'${caso}',1,'ativo','${pessoa(4)}',
    '45000000-0000-4000-8000-000000000031','${pessoa(1)}');
insert into cadastro.rede_cuidado_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
 values ('${redeId}','${caso}',1,${rede},'${pessoa(1)}');
insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id)
 values ('${documento}','${caso}','${pessoa(1)}'), ('${documentoInterno}','${caso}','${pessoa(1)}');
insert into cadastro.documento_caso_versao
 (id,documento_id,paciente_id,versao,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id)
 values ${documentos
   .map(
     ([id, conteudo]) =>
       `('${id}','${id}','${caso}',1,'Plano','${id === documento ? 'equipe_e_familia' : 'equipe'}',
   'disponivel',${conteudo},'${pessoa(1)}')`,
   )
   .join(', ')};
insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
 select gen_random_uuid(), chave, 'true', 'booleano', 'Recurso fictício da J14', 'servidor'
 from unnest(array['ffcm.pacientes.ativo','ffcm.rede_cuidado.ativa','ffcm.documentos.ativo',
   'ffcm.portal_familia.ativo','ffcm.agenda_caso.ativo']) as flags(chave)
 on conflict (chave) do update set valor = excluded.valor;
commit;
`);

async function entrarFinanceiroInterno() {
  const cliente = createClient(ambiente.supabaseUrl, ambiente.anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await cliente.auth.signInWithPassword({
    email: emailFinanceiro,
    password: senhaFinanceiro,
  });
  assert.equal(error, null);
  assert.ok(data.session);
  const admissao = await cliente.schema('api').rpc('admitir_sessao_interna_nativa', {
    p_request_id: crypto.randomUUID(),
  });
  assert.equal(admissao.error, null);
  const admitida = sessaoNativaSchema.parse(admissao.data);
  assert.equal(admitida.usuario.perfil, 'financeiro');
  return {
    sid: admitida.session_id,
    cookies: await cookiesDaSessao(ambiente.supabaseUrl, ambiente.anon, data.session.access_token, {
      fluxo,
    }),
  };
}

const navegador = await chromium.launch();
const latencias: number[] = [];
try {
  for (const perfil of [
    { id: 'administradora', n: 1, modo: 'google' },
    { id: 'profissional', n: 2, modo: 'google' },
    { id: 'case-manager', n: 4, modo: 'google' },
    { id: 'familia', n: 6, modo: 'interno' },
    { id: 'financeiro', n: 5, modo: 'google' },
    { id: 'financeiro-interno', n: 3, modo: 'interno' },
  ]) {
    for (const largura of [390, 1440]) {
      const contexto = await navegador.newContext({
        viewport: { width: largura, height: largura === 390 ? 844 : 900 },
        locale: 'pt-BR',
        timezoneId: 'America/Sao_Paulo',
        serviceWorkers: 'block',
      });
      await contexto.route('**/*', (rota) =>
        new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
      );
      const conta =
        perfil.id === 'financeiro-interno'
          ? await entrarFinanceiroInterno()
          : {
              sid: sessao(perfil.n),
              ...(await criarSessaoFicticia(ambiente, perfil.n, {
                fluxo,
                ...(perfil.modo === 'interno' ? { metodoAuth: 'password' } : {}),
              })),
            };
      const { sid } = conta;
      await contexto.addCookies(
        [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
      );
      await contexto.addInitScript(
        ({ sid, fluxo, modo }) => {
          sessionStorage.setItem('modo-acesso', modo);
          sessionStorage.setItem(`fluxo-${modo}`, fluxo);
          sessionStorage.setItem(`sessao-${modo}`, sid);
        },
        { sid, fluxo, modo: perfil.modo },
      );

      const headers = { 'x-sessao': sid, 'x-fluxo': fluxo, origin: origem };
      const financeiro = perfil.id.startsWith('financeiro');
      const familia = perfil.id === 'familia';
      const administradora = perfil.id === 'administradora';
      if (administradora && largura === 390) {
        for (const compromisso of [
          { id: compromissoPublicado, tipo: 'consulta', audiencia: 'equipe_e_familia', horas: 0 },
          { id: compromissoInterno, tipo: 'visita', audiencia: 'equipe', horas: 8 },
        ]) {
          const inicio = inicioCompromisso.getTime() + compromisso.horas * 3_600_000;
          const criado = await contexto.request.post(`${origem}/api/agenda/compromissos`, {
            headers,
            data: {
              id: compromisso.id,
              versao_id: crypto.randomUUID(),
              paciente_id: caso,
              profissional_id: pessoa(2),
              tipo: compromisso.tipo,
              modalidade: 'presencial',
              local: null,
              audiencia: compromisso.audiencia,
              inicio: new Date(inicio).toISOString(),
              fim: new Date(inicio + 3_600_000).toISOString(),
            },
          });
          assert.equal(criado.status(), 200, await criado.text());
        }
      }
      const inicio = performance.now();
      const direta = await contexto.request.post(origem + caminhoBuscaGlobal, {
        headers,
        data: { q: 'aurora' },
      });
      assert.equal(direta.status(), financeiro ? 403 : 200, await direta.text());
      if (!financeiro) {
        latencias.push(performance.now() - inicio);
        assert.match(direta.headers()['cache-control'] ?? '', /no-store/);
        const dados = respostaBuscaSchema.parse((await direta.json()).dados);
        assert.equal(dados.compromissosDisponiveis, true);
        assert.deepEqual(dados.parcial, []);
        assert.deepEqual(
          dados.itens.map(({ tipo }) => tipo),
          familia
            ? ['caso', 'documento', 'compromisso']
            : [
                'caso',
                'pessoa',
                'documento',
                'documento',
                'compromisso',
                'compromisso',
                'compromisso',
              ],
          `Grupos do perfil ${perfil.id}`,
        );
        const compromissos = dados.itens.filter(({ tipo }) => tipo === 'compromisso');
        const publicado = compromissos.find(({ id }) => id === compromissoPublicado);
        assert.ok(publicado?.tipo === 'compromisso');
        assert.equal(publicado.dia, diaCompromisso);
        assert.match(publicado.rotulo, /^Consulta · Auróra Fictícia/);
        assert.equal(
          compromissos.some(({ id }) => id === compromissoInterno),
          !familia,
        );
        assert.equal(
          compromissos.some(({ id }) => id === compromissoEncerrado),
          !familia,
        );
      } else {
        const erro = await direta.json();
        assert.equal(erro.erro.codigo, 'sem_permissao');
        assert.ok(!('dados' in erro));
        assert.doesNotMatch(JSON.stringify(erro), /Auróra|compromissos|itens|parcial/);
      }
      if (perfil.id === 'profissional' || familia) {
        const semVinculo = await contexto.request.post(origem + caminhoBuscaGlobal, {
          headers,
          data: { q: 'Marina' },
        });
        const dados = respostaBuscaSchema.parse((await semVinculo.json()).dados);
        assert.deepEqual(dados.itens, []);
        assert.deepEqual(dados.parcial, []);
      }
      const pagina = await contexto.newPage();
      await pagina.goto(
        `${origem}/${financeiro ? '#administracao/financeiro/valores' : familia ? `#paciente/${caso}/dados` : '#home'}`,
      );
      if (financeiro) {
        await expect(pagina.getByRole('heading', { name: 'Financeiro do cuidado' })).toBeVisible();
      }
      const rotulo = financeiro ? 'Buscar destinos' : 'Buscar no Francescato';
      if (largura === 390) await expect(pagina.getByRole('button', { name: rotulo })).toBeVisible();
      else await expect(pagina.getByRole('searchbox', { name: rotulo })).toBeVisible();
      await pagina.keyboard.press('Control+k');
      const campo = pagina.getByRole('searchbox', { name: rotulo });
      await expect(campo).toBeFocused();
      await campo.fill(financeiro ? 'valor' : 'aurora');
      if (financeiro) {
        await expect(
          pagina.getByRole('search').getByRole('link', { name: 'Valor por turno' }),
        ).toBeVisible();
      } else {
        const busca = pagina.getByRole('search', { name: 'Destinos' });
        await expect(busca.getByRole('link', { name: titulo })).toBeVisible();
        await expect(busca.getByText('Digite pelo menos dois caracteres.')).toHaveCount(0);
        await expect(busca.getByRole('link', { name: 'Aurora da Rede' })).toHaveCount(
          familia ? 0 : 1,
        );
        await expect(busca.getByRole('link', { name: 'Aurora registro interno' })).toHaveCount(
          familia ? 0 : 1,
        );
      }
      const fontes = await pagina.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts]
          .filter((fonte) => fonte.status === 'loaded')
          .map((fonte) => fonte.family);
      });
      assert.match(fontes.join(', '), /DM Sans/);
      assert.equal(
        await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await pagina.screenshot({
        path: join(saida, `build-${perfil.id}-${largura}.png`),
        animations: 'disabled',
      });
      if (familia) {
        await pagina.getByRole('link', { name: titulo }).click();
        await expect(pagina).toHaveURL(new RegExp(documento));
        await expect(pagina.getByText(titulo, { exact: true })).toBeVisible();
      }
      if (administradora || familia) {
        await pagina.keyboard.press('Control+k');
        await campo.fill('consulta');
        const compromisso = pagina.getByRole('link', { name: /^Consulta · Auróra Fictícia/ });
        await expect(compromisso).toHaveAttribute(
          'href',
          familia
            ? `#paciente/${caso}/agenda-familiar/${compromissoPublicado}`
            : `#agenda/compromisso/${compromissoPublicado}/${diaCompromisso}`,
        );
        await compromisso.click();
        const destino = pagina.locator(
          familia
            ? '.portal-familia-compromissos [data-destaque][aria-current="true"]'
            : `[data-compromisso-id="${compromissoPublicado}"][data-destaque]`,
        );
        await expect(destino).toBeFocused();
        if (familia) {
          await expect(destino).toContainText('Consulta');
        } else {
          await expect(pagina.getByRole('button', { name: 'Dia' })).toHaveAttribute(
            'aria-pressed',
            'true',
          );
        }
        await pagina.screenshot({
          path: join(saida, `compromisso-${perfil.id}-${largura}.png`),
          animations: 'disabled',
        });
      }
      if (familia && largura === 1440) {
        // A consulta já publicada ocupa a primeira posição. A reunião ocupa a 61ª.
        sql(`
          with novos as materialized (
            select gen_random_uuid() id, ${literal(inicioCompromisso.toISOString())}::timestamptz
              + g * interval '2 hours' inicio, case when g = 60 then 'reuniao' else 'sessao' end tipo
            from generate_series(1,60) g
          ), compromissos as (
            insert into cadastro.compromisso_caso(id,paciente_id,criado_por_usuario_id)
            select id,'${caso}','${pessoa(1)}' from novos returning id,paciente_id
          )
          insert into cadastro.compromisso_caso_versao
            (id,compromisso_id,paciente_id,versao,tipo,profissional_usuario_id,inicio,fim,modalidade,
             audiencia,situacao,autor_usuario_id)
          select gen_random_uuid(),c.id,c.paciente_id,1,n.tipo,'${pessoa(2)}',n.inicio,
            n.inicio+interval '1 hour','presencial','equipe_e_familia','previsto','${pessoa(1)}'
          from compromissos c join novos n on n.id=c.id;
        `);
        const foraDaAgenda = await contexto.request.post(origem + caminhoBuscaGlobal, {
          headers,
          data: { q: 'reuniao', tipo: 'compromisso' },
        });
        assert.equal(foraDaAgenda.status(), 200, await foraDaAgenda.text());
        const dados = respostaBuscaSchema.parse((await foraDaAgenda.json()).dados);
        assert.deepEqual(dados.itens, []);
        assert.deepEqual(dados.parcial, []);
      }
      await contexto.close();
    }
  }
} finally {
  await navegador.close();
}
latencias.sort((a, b) => a - b);
console.log(
  `BUSCA_GLOBAL_CONECTADA_OK · ${latencias.length} leituras · mediana ${Math.round(latencias[Math.floor(latencias.length / 2)] ?? 0)} ms · máximo ${Math.round(latencias.at(-1) ?? 0)} ms`,
);
