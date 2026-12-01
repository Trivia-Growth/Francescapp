import { Campo } from './componentes/ui/campo.js';

type PacienteBuscavelLocal = {
  name: string;
  preferredName?: string;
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
export function BuscaPacientesLocal({ aoBuscar }: { aoBuscar(texto: string): void }) {
  return (
    <Campo
      id="busca-paciente-local"
      rotulo="Buscar paciente por nome ou nome preferido"
      tipo="search"
      classeEnvelope="mb-0"
      onInput={(evento) => aoBuscar(evento.currentTarget.value)}
    />
  );
}
