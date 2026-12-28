import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroConfiguracaoIndisponivel, type FonteDeConfiguracao } from '../configuracao.ts';
import { criarConexaoSupavisor } from './conexao-supavisor.ts';
import { configurarDependenciasEdge } from './dependencias-edge.ts';

class ClientePg extends EventEmitter {
  static atual: ClientePg;
  socket = new EventEmitter();
  connect = vi.fn(async () => {});
  end = vi.fn(async () => {});
  query = vi.fn(async (_sql: string) => ({ rows: [] }));

  constructor(readonly opcoes: import('pg').ClientConfig) {
    super();
    ClientePg.atual = this;
    this.socket.on('close', (erro: Error) => this.emit('error', erro));
  }
}

vi.mock('pg', () => ({
  default: {
    get Client() {
      return ClientePg;
    },
  },
}));

const ca = '-----BEGIN CERTIFICATE-----\nYQ==\n-----END CERTIFICATE-----';
const configuracao = {
  host: 'projeto-ficticio.pooler.supabase.com',
  porta: 6543,
  banco: 'postgres',
  usuario: 'ffcmapp_vault_login.projeto-ficticio',
  senha: 'ficticia',
  certificadoCa: ca,
};
const fonte = {
  FFCM_SUPABASE_URL: 'http://localhost:55421',
  FFCM_SUPABASE_ANON_KEY: 'chave-ficticia',
  FFCM_APP_ORIGIN: 'http://localhost:5173',
  FFCM_VAULT_CIFRA_KEY_ID: 'fixture-v1',
  FFCM_VAULT_ATESTADO_KEY_ID: 'fixture-v1',
  FFCM_VAULT_CIFRA_REFERENCIAS: 'fixture-v1=ffcmapp.cifra.fixture-v1',
  FFCM_VAULT_HMAC_REFERENCIA: 'ffcmapp.cifra.fixture-hmac',
  FFCM_VAULT_DB_HOST: configuracao.host,
  FFCM_VAULT_DB_NAME: configuracao.banco,
  FFCM_VAULT_DB_PORT: String(configuracao.porta),
  FFCM_VAULT_DB_USER: configuracao.usuario,
  FFCM_VAULT_DB_PASSWORD: configuracao.senha,
  FFCM_VAULT_DB_CA: ca,
};

describe('queda da conexão Supavisor', () => {
  let cliente: Awaited<ReturnType<ReturnType<typeof criarConexaoSupavisor>['connect']>>;
  beforeEach(async () => {
    cliente = await criarConexaoSupavisor(configuracao).connect();
  });

  it('rejeita a consulta quando o socket fecha e descarta a conexão sem rollback', async () => {
    const erro = new Error('Socket fechado durante consulta');
    ClientePg.atual.query.mockImplementationOnce(
      () =>
        new Promise((_resolve, rejeitar) => {
          ClientePg.atual.socket.once('close', rejeitar);
        }),
    );
    const resultado = expect(cliente.query('select 1')).rejects.toBe(erro);
    expect(() => ClientePg.atual.socket.emit('close', erro)).not.toThrow();
    await resultado;
    await cliente.release(true);
    expect(ClientePg.atual.query).toHaveBeenCalledTimes(1);
    expect(ClientePg.atual.end).toHaveBeenCalledOnce();
  });

  it('contém a queda entre consultas e fecha a conexão quebrada', async () => {
    expect(() => ClientePg.atual.socket.emit('close', new Error('Socket fechado'))).not.toThrow();
    await cliente.release(true);
    expect(ClientePg.atual.query).not.toHaveBeenCalled();
    expect(ClientePg.atual.end).toHaveBeenCalledOnce();
  });

  it('faz rollback ao descartar uma conexão saudável', async () => {
    await cliente.release(true);
    expect(ClientePg.atual.query).toHaveBeenCalledWith('ROLLBACK');
    expect(ClientePg.atual.end).toHaveBeenCalledOnce();
  });
});

describe('guardas da conexão Edge', () => {
  it('atesta o destino e TLS usados pelo mesmo conector D8', async () => {
    const { pool } = configurarDependenciasEdge(fonte);
    expect(pool.options).toMatchObject({
      host: configuracao.host,
      port: configuracao.porta,
      user: configuracao.usuario,
      database: configuracao.banco,
      tlsComCa: true,
    });
    expect(pool.options).not.toHaveProperty('password');
    expect(pool.options).not.toHaveProperty('ssl');
    const cliente = await pool.connect();
    expect(ClientePg.atual.opcoes).toMatchObject({
      host: configuracao.host,
      port: configuracao.porta,
      user: configuracao.usuario,
      database: configuracao.banco,
      ssl: { ca, rejectUnauthorized: true },
    });
    await cliente.release();
  });

  it.each([
    ['127.0.0.1', '55425'],
    ['127.0.0.1', '55445'],
    ['localhost', '55465'],
    ['127.0.0.1', '55485'],
  ])('aceita sem TLS o pooler local de um slot da pilha (%s:%s)', (host, porta) => {
    expect(() =>
      configurarDependenciasEdge({
        ...fonte,
        FFCM_VAULT_DB_HOST: host,
        FFCM_VAULT_DB_PORT: porta,
        FFCM_VAULT_DB_CA: '',
      }),
    ).not.toThrow();
  });

  it.each([
    ['host não loopback na porta de um slot', 'banco.example.test', '55445'],
    ['IP de rede na porta de um slot', '10.0.0.5', '55465'],
    ['pooler hospedado na porta de um slot', 'projeto.pooler.supabase.com', '55445'],
    ['loopback numa porta fora da lista', '127.0.0.1', '55426'],
    ['loopback entre slots', '127.0.0.1', '55435'],
    ['loopback além do slot 4', '127.0.0.1', '55505'],
    ['loopback abaixo do slot 1', '127.0.0.1', '55405'],
  ])('recusa sem TLS: %s', (_caso, host, porta) => {
    expect(() =>
      configurarDependenciasEdge({
        ...fonte,
        FFCM_VAULT_DB_HOST: host,
        FFCM_VAULT_DB_PORT: porta,
        FFCM_VAULT_DB_CA: '',
      }),
    ).toThrow(ErroConfiguracaoIndisponivel);
  });

  // Com CA válida (a da produção): a recusa tem de vir da guarda da Edge, não da exigência de CA
  // da conexão de baixo nível. Sem isto, tirar o teste de loopback passaria despercebido.
  it.each([
    ['host não loopback', 'banco.example.test', '55445'],
    ['IP de rede', '10.0.0.5', '55465'],
    ['pooler hospedado fora da 6543', 'projeto.pooler.supabase.com', '55445'],
  ])('recusa com TLS a porta de um slot fora do loopback: %s', (_caso, host, porta) => {
    expect(() =>
      configurarDependenciasEdge({ ...fonte, FFCM_VAULT_DB_HOST: host, FFCM_VAULT_DB_PORT: porta }),
    ).toThrow(ErroConfiguracaoIndisponivel);
  });

  it.each([
    ['host fora do pooler', { FFCM_VAULT_DB_HOST: 'banco.example.test' }],
    ['sufixo adicional', { FFCM_VAULT_DB_HOST: 'projeto.pooler.supabase.com.example.test' }],
    ['porta incorreta', { FFCM_VAULT_DB_PORT: '5432' }],
    ['porta direta local', { FFCM_VAULT_DB_HOST: '127.0.0.1', FFCM_VAULT_DB_PORT: '55422' }],
    ['CA ausente', { FFCM_VAULT_DB_CA: undefined }],
    ['CA vazia', { FFCM_VAULT_DB_CA: '' }],
    ...['postgres', 'service_role', 'supabase_admin'].flatMap(
      (usuario) =>
        [
          [usuario, { FFCM_VAULT_DB_USER: usuario }],
          [`${usuario} do tenant`, { FFCM_VAULT_DB_USER: `${usuario}.projeto-ficticio` }],
        ] as const,
    ),
  ] satisfies ReadonlyArray<readonly [string, FonteDeConfiguracao]>)(
    'recusa %s',
    (_caso, alteracao) => {
      expect(() => configurarDependenciasEdge({ ...fonte, ...alteracao })).toThrow(
        ErroConfiguracaoIndisponivel,
      );
    },
  );

  it.each([
    { host: 'https://banco.example.test' },
    { porta: 0 },
    { certificadoCa: '' },
    { certificadoCa: undefined },
    { usuario: 'postgres' },
    { usuario: 'service_role.projeto-ficticio' },
    { usuario: 'supabase_admin.projeto-ficticio' },
  ])('recusa configuração inválida na conexão de baixo nível', (alteracao) => {
    expect(() => criarConexaoSupavisor({ ...configuracao, ...alteracao })).toThrow(
      ErroConfiguracaoIndisponivel,
    );
  });
});
