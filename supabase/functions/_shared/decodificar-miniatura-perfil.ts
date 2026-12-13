/** Recebe a miniatura após a validação estrutural do RIFF / quadro VP8 e do teto de bytes. */
export async function decodificarMiniaturaPerfil(base64: string): Promise<boolean> {
  const { Image, ImageType } = await import('imagescript');
  const bytes = Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0));
  const cabecalho = new DataView(bytes.buffer);
  if (!ImageType.isWebP(bytes)) return false;
  try {
    const imagem = await Image.decode(bytes, {
      maxPixels: 262_144,
      threads: 1,
      applyOrientation: false,
      applyColorProfile: false,
      gainMap: false,
    });
    return (
      imagem.width === (cabecalho.getUint16(26, true) & 0x3fff) &&
      imagem.height === (cabecalho.getUint16(28, true) & 0x3fff)
    );
  } catch {
    return false;
  }
}
