// Protocolo fechado. Só constantes do roteiro, nunca texto de exceções ou da aplicação.
import { fsyncSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const pontos = `
INICIO ABRIR_PORTAL ABRIR_FILA RESPOSTA_ABERTURA CARTAO_AUSENTE CARTAO_VISIVEL LARGURA EMAIL
FOCO ENVIAR RESPOSTA_PEDIDO SEM_ENDERECO ALERTA_LIMITE RECIBO_PRIVADO ALVO_DECISAO DECIDIR
RETORNO_DECISAO CONFIRMACAO_DECISAO PAPEL_EQUIPE FICHA_NEGADA FILA_OCULTA NEGAR_DECISAO
NEGAR_LEITURA EMITIR_LINK DIALOGO COPIAR CLIPBOARD FORMATO_LINK FECHAR_DIALOGO ANTES_RESGATE
RESGATAR SEM_REFERENCIA ANTES_CONFIRMACAO CONFIRMAR ATIVAR ANTES_LOGIN IR_LOGIN DESTINO
VINCULO_UNICO AUDIENCIA_PORTAL NOVA_ABA REABRIR_PORTAL REUSO_NEGADO LOGIN_CONVITE LOGIN_COMUM
LOGIN_CAMPOS LOGIN_POST CINCO LISTAR_AUTOR RECUPERAR_CAMPO RETOMAR_AUTOR PREENCHER_CASO VINTE
RETOMAR_CASO OUTRO_AUTOR PROTOCOLO_DISTINTO CINCO_VISIVEIS LIBERAR DEZENOVE CHAVE_ORIGINAL
POST_DESLIGADO FILA_VAZIA LOTE_EXCLUSIVO ENCERRAR_PENDENCIAS CONFIRMAR_LIMPEZA SEM_EFEITOS
ESTADO_RECUSADO PRIMEIRO_RECIBO SEGUNDO_RECIBO PRIVACIDADE_HTTP PRIVACIDADE_TELA
FAMILIAR_SEM_FILA OUTRO_CASO FILA_CM ESTADO_APROVADO CM_SEM_EMISSOR EMISSAO_NEGADA
CONVITE_SEM_LINK AUDITORIA_CM CONVITE_RECUSADO_AUSENTE LINK_UNICO AUDITORIA_MINIMA
SEM_EMAIL_URL SESSAO_A SESSAO_B EQUIPE CANAL_LINK
`
  .trim()
  .split(/\s+/);
const etapas = `DESLIGADO RECUSA RECIBOS_PRIVADOS ALCADAS SUBSTITUTO SEM_VINCULO APROVACAO_CM
  COPIA_LOCAL ACEITE_UNICO TETO_AUTOR TETO_CASO VAGA_SEQUENCIAL ISOLAMENTO`.split(/\s+/);
const globais = ['FIXTURE', 'SESSOES', 'CHROMIUM', 'HABILITAR', 'ENCERRAR'];
const obrigatorias = new Set();
const aceitas = new Set();
function permitir(prefixo, codigos) {
  for (const codigo of codigos) {
    aceitas.add(`${prefixo}_ANTES_${codigo}`);
    aceitas.add(`${prefixo}_FALHOU_${codigo}`);
  }
}
permitir('PEDIDO_0_INFRA', ['MIGRAR', 'BUILD', 'SERVICOS', 'RUNNER']);
for (const largura of [0, 390, 1440]) {
  for (const etapa of largura ? etapas : globais) {
    const prefixo = `PEDIDO_${largura}_${etapa}`;
    permitir(prefixo, pontos);
    aceitas.add(`${prefixo}_OK`);
    obrigatorias.add(`${prefixo}_OK`);
  }
}
const eventoCm =
  /^PEDIDO_(390|1440)_ALCADAS_EVENTO_(GET_FILA|(SESSAO|CARTEIRA|PAPEL|FILA)_([1-5][0-9]{2}|OUTRO))$/;
for (const largura of [390, 1440]) {
  permitir(`PEDIDO_${largura}_ALCADAS`, [
    'NAVEGAR_CM',
    'SESSAO_CM',
    'CARTEIRA_CM',
    'TITULAR_CM',
    'ABA_CM',
    'SECAO_CM',
    'EMISSAO_GET_FILA',
    'RETORNO_GET_FILA',
    'STATUS_FILA',
    'RENDERIZAR_FILA',
  ]);
}
const final = 'PEDIDO_PORTAL_LINK_CONECTADO_OK';
let falha = false;
let gravou = false;
let terminou = false;
try {
  // Drenar mesmo depois de uma falha para não alterar o exit do produtor por SIGPIPE.
  for await (const linha of createInterface({
    input: process.stdin,
    crlfDelay: Number.POSITIVE_INFINITY,
  })) {
    if (falha || process.exitCode) continue;
    if (linha === final) {
      if (obrigatorias.size || terminou) {
        process.exitCode = 65;
        continue;
      }
      terminou = true;
    } else if (!aceitas.has(linha) && !eventoCm.test(linha)) continue;
    falha = linha.includes('_FALHOU_');
    obrigatorias.delete(linha);
    try {
      writeFileSync(1, `${linha}\n`);
      gravou = true;
    } catch {
      process.exitCode = 74;
    }
  }
  fsyncSync(1);
  if (!gravou) process.exitCode = 74;
  else if (falha && terminou) process.exitCode = 65;
} catch {
  process.exitCode = 74;
}
