import { webpValido } from '../packages/contracts/src/retrato-webp.ts';

/** Alguns encoders do navegador usam um contêiner estendido mesmo num canvas opaco.
 * Preserva só o quadro VP8 gerado pelo canvas; jamais recebe os bytes do arquivo escolhido. */
function quadroWebpDoCanvas(url: string) {
  const prefixo = 'data:image/webp;base64,';
  if (!url.startsWith(prefixo)) return '';
  const foto = url.slice(prefixo.length);
  if (webpValido(foto)) return foto;
  const binario = atob(foto);
  if (!binario.startsWith('RIFF') || binario.slice(8, 12) !== 'WEBP') return '';
  const bytes = Uint8Array.from(binario, (letra) => letra.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  for (let inicio = 12; inicio + 8 <= bytes.length; ) {
    const tamanho = view.getUint32(inicio + 4, true);
    const fim = inicio + 8 + tamanho + (tamanho % 2);
    if (fim > bytes.length) return '';
    if (binario.slice(inicio, inicio + 4) === 'VP8 ') {
      const quadro = new Uint8Array(12 + fim - inicio);
      quadro.set(bytes.subarray(0, 12));
      quadro.set(bytes.subarray(inicio, fim), 12);
      new DataView(quadro.buffer).setUint32(4, quadro.length - 8, true);
      return btoa(Array.from(quadro, (byte) => String.fromCharCode(byte)).join(''));
    }
    inicio = fim;
  }
  return '';
}

export async function prepararRetrato(arquivo: File, limiteBase64: number) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type) ||
    arquivo.size > 5 * 1024 * 1024
  )
    throw new Error();
  const origem = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    imagem.src = origem;
    await imagem.decode();
    // A decodificação seguida de nova codificação deixa de fora metadados do arquivo.
    const largura = imagem.naturalWidth;
    const altura = imagem.naturalHeight;
    const lado = Math.min(largura, altura);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 144;
    const contexto = canvas.getContext('2d', { alpha: false });
    if (!contexto) throw new Error();
    contexto.fillStyle = '#f5f0e7';
    contexto.fillRect(0, 0, 144, 144);
    contexto.drawImage(
      imagem,
      (largura - lado) / 2,
      (altura - lado) / 2,
      lado,
      lado,
      0,
      0,
      144,
      144,
    );
    for (const qualidade of [0.8, 0.65, 0.5, 0.35]) {
      const foto = quadroWebpDoCanvas(canvas.toDataURL('image/webp', qualidade));
      if (foto.length <= limiteBase64 && webpValido(foto)) return foto;
    }
    throw new Error();
  } finally {
    URL.revokeObjectURL(origem);
  }
}
