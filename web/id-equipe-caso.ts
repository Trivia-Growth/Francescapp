/** J4b: ids do caminho do Case Manager na Equipe do caso, derivados como o banco os confere
 * (`cadastro.cm_id_derivado`, migration 20261208900000). O servidor recusa qualquer outro id,
 * então o cliente não escolhe o id do vínculo, da reserva ou do comando de encerramento. */
export async function derivarIdEquipeCaso(partes: readonly string[]): Promise<string> {
  const resumo = new Uint8Array(
    await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`ffcm:equipe-caso:v1:${partes.join(':')}`),
    ),
  );
  const h = [...resumo.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const variante = '89ab'[Number.parseInt(h.charAt(16), 16) % 4];
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variante}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
