/** Aceita só a forma simples: RIFF com um único bloco `VP8 ` de quadro-chave visível.
 * Bytes depois do bloco, VP8X, ALPH, EXIF, XMP ou ICCP são recusados (sem metadados). */
export function webpValido(base64: string) {
  try {
    const binario = atob(base64);
    if (btoa(binario) !== base64 || !binario.startsWith('RIFF') || binario.slice(8, 12) !== 'WEBP')
      return false;
    const bytes = Uint8Array.from(binario, (letra) => letra.charCodeAt(0));
    if (bytes.length < 30) return false;
    const cabecalho = new DataView(bytes.buffer);
    if (cabecalho.getUint32(4, true) !== bytes.length - 8) return false;
    if (binario.slice(12, 16) !== 'VP8 ') return false;
    const tamanho = cabecalho.getUint32(16, true);
    const preenchimento = tamanho % 2;
    if (tamanho < 10 || 20 + tamanho + preenchimento !== bytes.length) return false;
    if (preenchimento === 1 && bytes.at(-1) !== 0) return false;
    const marca = (bytes[20] ?? 0) | ((bytes[21] ?? 0) << 8) | ((bytes[22] ?? 0) << 16);
    const quadroChave = (marca & 1) === 0;
    const visivel = ((marca >> 4) & 1) === 1;
    const primeiraParticao = marca >>> 5;
    if (!quadroChave || !visivel || primeiraParticao === 0 || primeiraParticao > tamanho - 10)
      return false;
    if (binario.slice(23, 26) !== '\x9d\x01\x2a') return false;
    const largura = cabecalho.getUint16(26, true) & 0x3fff;
    const altura = cabecalho.getUint16(28, true) & 0x3fff;
    return largura > 0 && largura <= 512 && altura > 0 && altura <= 512;
  } catch {
    return false;
  }
}
