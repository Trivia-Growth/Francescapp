/** Serviço principal mínimo do Edge Runtime para `scripts/medir-partida-frio-api-edge.sh`.
 *
 * Faz o que o serviço principal da CLI faz para `/functions/v1/<nome>/...`: política
 * `per_worker`, um worker de usuário por função, reaproveitado enquanto vive. Não é rota de
 * domínio nem vai para produção; só existe para medir partida a frio no runtime real. */

declare const EdgeRuntime: {
  userWorkers: {
    create(
      opcoes: Record<string, unknown>,
    ): Promise<{ fetch(request: Request): Promise<Response> }>;
  };
};

const raiz = Deno.env.get('FFCM_PARTIDA_FUNCOES') ?? '';

Deno.serve(async (request: Request) => {
  const nome = /^\/functions\/v1\/([a-z0-9-]+)(?:\/|$)/.exec(new URL(request.url).pathname)?.[1];
  if (!nome || nome === 'prontidao-inexistente') return new Response('pronto', { status: 404 });
  const worker = await EdgeRuntime.userWorkers.create({
    servicePath: `${raiz}/${nome}`,
    memoryLimitMb: 256,
    workerTimeoutMs: 400_000,
    noModuleCache: false,
    importMapPath: `${raiz}/deno.json`,
    envVars: Object.entries(Deno.env.toObject()),
    forceCreate: false,
    netAccessDisabled: false,
    cpuTimeSoftLimitMs: 10_000,
    cpuTimeHardLimitMs: 20_000,
    staticPatterns: [],
  });
  return worker.fetch(request);
});
