import { Search } from 'lucide-react';
import { Campo } from './componentes/ui/campo.js';

export const ROTULO_BUSCA = 'Buscar pessoa acompanhada por nome';

type PacienteBuscavelLocal = {
  name: string;
  preferredName?: string | undefined;
};

const normalizar = (texto: string): string =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();

/** Filtra apenas registros já carregados pela prévia local. */
export function correspondeBuscaPacienteLocal(
  paciente: PacienteBuscavelLocal,
  texto: string,
): boolean {
  const busca = normalizar(texto);
  return [paciente.name, paciente.preferredName ?? ''].some((nome) =>
    normalizar(nome).includes(busca),
  );
}

/** Filtra a lista que já foi carregada pela demonstração. */
export function BuscaPacientesLocal({
  aoBuscar,
  valor,
  apresentacao,
}: {
  aoBuscar(texto: string): void;
  valor?: string;
  apresentacao?: 'carteira';
}) {
  if (apresentacao === 'carteira') {
    return (
      <div className="francescato-busca">
        <label className="francescato-busca-campo">
          <Search size={19} aria-hidden="true" />
          <span className="sr-only">{ROTULO_BUSCA}</span>
          <input
            id="busca-carteira"
            type="search"
            value={valor}
            aria-describedby="busca-carteira-escopo"
            placeholder="Nome ou nome de preferência"
            onChange={(evento) => aoBuscar(evento.currentTarget.value)}
          />
        </label>
        <small id="busca-carteira-escopo">Busca nesta página.</small>
      </div>
    );
  }
  return (
    <Campo
      id="busca-paciente-local"
      rotulo={ROTULO_BUSCA}
      tipo="search"
      placeholder="Nome ou nome de preferência"
      classeEnvelope="mb-0"
      onInput={(evento) => aoBuscar(evento.currentTarget.value)}
    />
  );
}
