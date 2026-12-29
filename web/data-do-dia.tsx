import { CalendarDays } from 'lucide-react';

const formato = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

export function DataDoDia() {
  return (
    <span className="seu-dia-data">
      <CalendarDays aria-hidden="true" size={17} />
      {formato.format(new Date())}
    </span>
  );
}
