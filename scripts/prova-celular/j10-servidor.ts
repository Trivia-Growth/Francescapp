// No produto, a borda encaminha a transcrição para a função de domínio e as rotas E12 para api.
// O laboratório serve os dois isolates em portas distintas e conserva a mesma assinatura do proxy.
const porta = process.env.FFCM_EDGE_PORTA;
const portaTranscricao = process.env.FFCM_J10_EDGE_TRANSCRICAO_PORTA;
if (!porta || !portaTranscricao || !/^5542[6-9]$/.test(porta) || !/^55429$/.test(portaTranscricao))
  throw new Error('Portas da Edge local da J10 indisponíveis.');

const fetchOriginal = globalThis.fetch;
globalThis.fetch = (recurso, opcoes) => {
  if (typeof recurso === 'string' && recurso.startsWith(`http://127.0.0.1:${porta}/transcricao/`)) {
    const destino = new URL(recurso);
    destino.port = portaTranscricao;
    return fetchOriginal(destino, opcoes);
  }
  return fetchOriginal(recurso, opcoes);
};

await import('../local/servidor-local.ts');
