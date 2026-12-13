import {
  type DadosProvaConviteFamiliar,
  dadosProvaConviteFamiliarSchema,
  type ProvaConviteFamiliar,
} from '../../../../packages/contracts/src/identidade.ts';
import type { ConexaoCofrePostgres } from '../../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type {
  AadCifra,
  CifraAutenticada,
} from '../../../../supabase/functions/_shared/cifra-autenticada.ts';

function aad(conviteId: string): AadCifra {
  return {
    tabela: 'identidade.convite_familiar',
    registro_id: conviteId,
    campo: 'prova',
    formato: 1,
  };
}

/** O endereço recebe um ticket da aplicação. A credencial nativa só abre no servidor. */
export async function selarProvaConviteFamiliar(
  cifra: Pick<CifraAutenticada, 'cifrar'>,
  dados: DadosProvaConviteFamiliar,
): Promise<ProvaConviteFamiliar> {
  const entrada = dadosProvaConviteFamiliarSchema.parse(dados);
  return {
    convite_id: entrada.convite_id,
    modo: entrada.modo,
    ...(entrada.modo === 'existente' ? { entrada: entrada.entrada } : {}),
    selo: await cifra.cifrar(JSON.stringify(entrada), aad(entrada.convite_id)),
  };
}

export async function abrirProvaConviteFamiliar(
  cifra: Pick<CifraAutenticada, 'decifrar'>,
  prova: ProvaConviteFamiliar,
  agora = Date.now(),
): Promise<DadosProvaConviteFamiliar | null> {
  try {
    const texto = await cifra.decifrar(prova.selo, aad(prova.convite_id));
    const dados = dadosProvaConviteFamiliarSchema.parse(JSON.parse(texto));
    return dados.convite_id === prova.convite_id &&
      dados.modo === prova.modo &&
      prova.entrada === (dados.modo === 'existente' ? dados.entrada : undefined) &&
      Date.parse(dados.expira_em) > agora
      ? dados
      : null;
  } catch {
    return null;
  }
}

/** Confere a tentativa antes de o Auth consumir seu token. A ativação confere de novo sob trava. */
export async function provaConviteFamiliarVigente(
  pool: ConexaoCofrePostgres,
  dados: DadosProvaConviteFamiliar,
) {
  const cliente = await pool.connect();
  let descartar = true;
  try {
    await cliente.query('BEGIN READ ONLY');
    await cliente.query("SET LOCAL statement_timeout = '5s'");
    await cliente.query('SET LOCAL ROLE ffcmapp_vault_executor');
    const consulta = await cliente.query<{ vigente: boolean }>(
      'select identidade.prova_convite_familiar_vigente($1::uuid, $2::uuid, $3::uuid, $4::text) as vigente',
      [dados.convite_id, dados.tentativa_id, dados.usuario_id, dados.modo],
    );
    await cliente.query('COMMIT');
    descartar = false;
    return consulta.rows[0]?.vigente === true;
  } finally {
    await cliente.release(descartar);
  }
}
