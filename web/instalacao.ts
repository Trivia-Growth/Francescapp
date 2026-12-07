import { useCallback, useEffect, useState } from 'react';
import { PREFERENCIA_AVISO_INSTALACAO } from './casca-offline.js';

export const ROTA_INSTALACAO = '#regras/instalar';

export type Aparelho = 'ios' | 'android' | 'computador';

export function detectarAparelho(): Aparelho {
  const { userAgent, platform, maxTouchPoints } = navigator;
  // O iPad pode se identificar como Mac quando pede a versão para computador.
  if (/iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1))
    return 'ios';
  return /Android/i.test(userAgent) ? 'android' : 'computador';
}

// O Chrome emite um evento de uso único, ainda fora dos tipos DOM padronizados.
type ConviteInstalacao = Event & { prompt: () => Promise<unknown> };

function jaInstalado(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function lerDispensa(): boolean {
  try {
    return localStorage.getItem(PREFERENCIA_AVISO_INSTALACAO) === '1';
  } catch {
    return false;
  }
}

export function useInstalacao() {
  const [aparelho] = useState(detectarAparelho);
  const [instalado, definirInstalado] = useState(jaInstalado);
  const [dispensado, definirDispensado] = useState(lerDispensa);
  const [convite, definirConvite] = useState<ConviteInstalacao | null>(null);

  const dispensar = useCallback(() => {
    definirDispensado(true);
    try {
      // Só a escolha neste navegador. Nenhum vínculo com a conta.
      localStorage.setItem(PREFERENCIA_AVISO_INSTALACAO, '1');
    } catch {
      // A escolha vale enquanto a página estiver aberta.
    }
  }, []);

  useEffect(() => {
    function receberConvite(evento: Event) {
      evento.preventDefault();
      definirConvite(evento as ConviteInstalacao);
    }
    function confirmarInstalacao() {
      definirInstalado(true);
      definirConvite(null);
      dispensar();
    }
    if (aparelho === 'android') window.addEventListener('beforeinstallprompt', receberConvite);
    window.addEventListener('appinstalled', confirmarInstalacao);
    return () => {
      window.removeEventListener('beforeinstallprompt', receberConvite);
      window.removeEventListener('appinstalled', confirmarInstalacao);
    };
  }, [aparelho, dispensar]);

  async function instalar() {
    if (!convite || instalado) return;
    definirConvite(null);
    try {
      await convite.prompt();
    } catch {
      // O passo a passo pelo menu continua disponível se o navegador recusar.
    }
  }

  return {
    aparelho,
    instalado,
    podeInstalar: convite !== null && !instalado,
    mostrarAviso: aparelho !== 'computador' && !dispensado && !instalado,
    dispensar,
    instalar,
  };
}
