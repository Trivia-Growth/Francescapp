import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { iniciarStubIntegracoes, type ChamadaStub } from '../local/stub-integracoes.ts';

const base = '/google-apis/calendar/v3';
export const agendaFicticia = 'agenda-controle@group.calendar.google.com';
export const leitorFicticio = 'pessoa-ficticia-2@example.test';
const dono = 'agenda@example.test';
const acl = `${base}/calendars/${encodeURIComponent(agendaFicticia)}/acl`;
const regra = (role: 'reader' | 'owner', value: string) => ({
  id: `user:${value}`,
  role,
  scope: { type: 'user', value },
  etag: `"${role}-ficticio-v1"`,
});
const leitor = regra('reader', leitorFicticio);
const proprietario = regra('owner', dono);
const oauth = new Set([
  'GET /google-contas/o/oauth2/v2/auth',
  'POST /google-oauth/token',
  'GET /google-apis/oauth2/v3/certs',
]);

// Calendário de um único controle. O OAuth continua no dublê compartilhado, por loopback.
export async function iniciarStubEspelho(
  porta: number,
  observar: (acao: 'criar_agenda' | 'compartilhar' | 'retirar_acl', marca?: string) => void,
) {
  const stub = await iniciarStubIntegracoes({ porta: 0 });
  const chamadas: ChamadaStub[] = [];
  const acessos = new Set<string>();
  const mutacoes: string[] = [];
  let erros = 0;
  let agenda: { id: string; description: string; dataOwner: string } | undefined;
  let temLeitor = false;
  const regras = () => (agenda ? [proprietario, ...(temLeitor ? [leitor] : [])] : []);
  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const metodo = req.method ?? 'GET';
      const caminho = url.pathname;
      chamadas.push({ metodo, caminho });
      const responder = (status: number, dados?: object) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(dados === undefined ? undefined : JSON.stringify(dados));
      };
      const corpo = async () => {
        const partes: Buffer[] = [];
        for await (const parte of req) partes.push(parte);
        return Buffer.concat(partes).toString('utf8');
      };
      if (oauth.has(`${metodo} ${caminho}`)) {
        const resposta = await fetch(stub.url + caminho + url.search, {
          method: metodo,
          headers: { 'content-type': req.headers['content-type'] ?? 'application/json' },
          body: metodo === 'POST' ? await corpo() : undefined,
          redirect: 'manual',
          signal: AbortSignal.timeout(5_000),
        });
        const dados = Buffer.from(await resposta.arrayBuffer());
        if (metodo === 'POST' && resposta.ok) {
          const { access_token } = JSON.parse(dados.toString('utf8'));
          assert.ok(typeof access_token === 'string');
          acessos.add(`Bearer ${access_token}`);
        }
        res.writeHead(resposta.status, Object.fromEntries(resposta.headers));
        return res.end(dados);
      }
      assert.ok(acessos.has(req.headers.authorization ?? ''));
      if (metodo === 'GET' && caminho === `${base}/users/me/calendarList`)
        return responder(200, { items: agenda ? [agenda] : [] });
      if (metodo === 'POST' && caminho === `${base}/calendars`) {
        const { description } = JSON.parse(await corpo());
        assert.equal(agenda, undefined);
        assert.match(description, /^ffcmapp:agenda:[a-f\d]{64}$/);
        observar('criar_agenda', description);
        agenda = { id: agendaFicticia, description, dataOwner: dono };
        mutacoes.push('criar_agenda');
        return responder(200, agenda);
      }
      assert.ok(agenda);
      if (metodo === 'GET' && caminho === acl) return responder(200, { items: regras() });
      if (metodo === 'POST' && caminho === acl) {
        assert.equal(temLeitor, false);
        assert.deepEqual(JSON.parse(await corpo()), { role: leitor.role, scope: leitor.scope });
        observar('compartilhar');
        temLeitor = true;
        mutacoes.push('compartilhar');
        return responder(200, leitor);
      }
      if (metodo === 'DELETE' && caminho === `${acl}/${encodeURIComponent(leitor.id)}`) {
        assert.ok(temLeitor);
        assert.equal(req.headers['if-match'], leitor.etag);
        observar('retirar_acl');
        temLeitor = false;
        mutacoes.push('retirar_acl');
        return responder(204);
      }
      erros++;
      return responder(501);
    } catch {
      erros++;
      res.writeHead(422).end();
    }
  });

  try {
    await new Promise<void>((resolve, reject) => {
      servidor.once('error', reject);
      servidor.listen(porta, '127.0.0.1', resolve);
    });
  } catch (erro) {
    await stub.fechar();
    throw erro;
  }
  const endereco = servidor.address();
  assert.ok(endereco && typeof endereco !== 'string');
  return {
    url: `http://127.0.0.1:${endereco.port}`,
    chamadas,
    mutacoes,
    erros: () => erros,
    papeis: () => regras().map((r) => r.role),
    async fechar() {
      await new Promise<void>((fim) => servidor.close(() => fim()));
      await stub.fechar();
    },
  };
}
