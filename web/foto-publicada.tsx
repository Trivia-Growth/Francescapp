import { useEffect, useState } from 'react';

export function FotoPublicada({
  base64,
  classe = 'portal-familia-foto',
  tamanho = 56,
  carregamento,
  aoFalhar,
}: {
  base64: string;
  classe?: string;
  tamanho?: number;
  carregamento?: 'lazy' | 'eager';
  aoFalhar?: () => void;
}) {
  const [origem, definirOrigem] = useState<string>();
  const [falhou, definirFalhou] = useState(false);
  useEffect(() => {
    const bytes = Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
    definirOrigem(url);
    return () => URL.revokeObjectURL(url);
  }, [base64]);
  return origem && !falhou ? (
    <img
      className={classe}
      width={tamanho}
      height={tamanho}
      loading={carregamento}
      decoding="async"
      src={origem}
      alt=""
      onError={() => {
        definirFalhou(true);
        aoFalhar?.();
      }}
    />
  ) : null;
}
