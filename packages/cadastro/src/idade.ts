import { dataNascimentoSchema } from '../../contracts/src/cadastro.ts';

const dataCivil = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export function calcularIdade(nascimento: string, agora = new Date()): number | null {
  const hoje = dataCivil.format(agora);
  const data = dataNascimentoSchema.parse(nascimento);
  const idade =
    Number(hoje.slice(0, 4)) - Number(data.slice(0, 4)) - Number(hoje.slice(5) < data.slice(5));
  return idade >= 0 && idade <= 130 ? idade : null;
}
