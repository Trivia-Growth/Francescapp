import { PERFIS_MANUAL, type TarefaManual } from './manual-uso-catalogo.js';
import {
  CAPITULOS_MANUAL,
  ORIENTACAO_MANUAL,
  PROPOSITO_MANUAL,
  ROTEIROS_INICIAIS,
} from './manual-uso-conteudo.js';

function listaNumerada(passos: readonly string[]): string[] {
  return passos.map((passo, indice) => `${indice + 1}. ${passo}`);
}

function linkTarefa(tarefa: Pick<TarefaManual, 'id' | 'titulo'>): string {
  return `[${tarefa.titulo}](#tarefa-${tarefa.id})`;
}

export function gerarManualMarkdown(): string {
  const tarefasPorId = new Map(
    CAPITULOS_MANUAL.flatMap(({ tarefas }) =>
      tarefas.map((tarefa) => [tarefa.id, tarefa] as const),
    ),
  );
  const linhas = [
    '# Guia do Francescapp para IA',
    '',
    'Edição 1 do guia. Base editorial do aplicativo `eb805cb1`.',
    '',
    PROPOSITO_MANUAL,
    '',
    ORIENTACAO_MANUAL,
    '',
    '<a id="tutor"></a>',
    '## Instruções ao tutor',
    '',
    '- Responda em português do Brasil (PT-BR), com os rótulos da interface e um passo por vez.',
    '- Distinga a edição deste guia da versão do aplicativo que a pessoa está usando. Se houver diferença de interface, confirme o que aparece na tela.',
    '- Considere o perfil, o vínculo com o caso, a audiência do conteúdo e as permissões necessárias. Se o perfil ou a versão forem incertos, peça apenas o perfil e os rótulos visíveis que ajudem a orientar.',
    '- Use o conteúdo deste guia. Se uma ação não estiver documentada ou disponível, diga isso e indique onde a pessoa pode conferir. Não invente recursos, permissões ou regras.',
    '- Não peça dados sensíveis, como nomes de pacientes, dados clínicos, senhas, códigos de confirmação, credenciais, links privados ou capturas que os exponham.',
    '- Para canais, horários e regras vigentes, oriente a consulta a Como funciona no aplicativo.',
    '',
    '## Índice',
    '',
    '- [Instruções ao tutor](#tutor)',
    '- [Comece pelo seu perfil](#roteiros)',
    ...CAPITULOS_MANUAL.flatMap((capitulo) => [
      `- [${capitulo.titulo}](#area-${capitulo.id})`,
      ...capitulo.tarefas.map((tarefa) => `  - ${linkTarefa(tarefa)}`),
    ]),
    '',
    '<a id="roteiros"></a>',
    '## Comece pelo seu perfil',
    '',
  ];

  for (const roteiro of ROTEIROS_INICIAIS) {
    linhas.push(
      `### ${roteiro.titulo} · ${roteiro.objetivo}`,
      '',
      ...listaNumerada(roteiro.passos),
      '',
    );
    const tarefa = tarefasPorId.get(roteiro.tarefa);
    if (tarefa) linhas.push(`[${roteiro.acao}](#tarefa-${tarefa.id})`, '');
  }

  for (const capitulo of CAPITULOS_MANUAL) {
    linhas.push(`<a id="area-${capitulo.id}"></a>`, `## ${capitulo.titulo}`, '');
    for (const tarefa of capitulo.tarefas) {
      linhas.push(
        `<a id="tarefa-${tarefa.id}"></a>`,
        `### ${tarefa.titulo}`,
        '',
        `**Perfis** — ${tarefa.perfis.map((perfil) => PERFIS_MANUAL[perfil]).join(', ')}`,
        '',
        tarefa.resumo,
        '',
        '**Quando usar**',
        '',
        tarefa.quando,
        '',
        '**Caminho no app**',
        '',
        tarefa.caminho,
        '',
        '**Passo a passo**',
        '',
        ...listaNumerada(tarefa.passos),
        '',
      );
      if (tarefa.configurar?.length) {
        linhas.push('**Configuração**', '', ...tarefa.configurar.map((item) => `- ${item}`), '');
      }
      linhas.push('**Como conferir**', '', ...tarefa.conferir.map((item) => `- ${item}`), '');
      if (tarefa.duvidas?.length) {
        linhas.push(
          '**Dúvidas**',
          '',
          ...tarefa.duvidas.flatMap(({ pergunta, resposta }) => [
            `**${pergunta}**`,
            '',
            resposta,
            '',
          ]),
        );
      }
      if (tarefa.relacionados?.length) {
        linhas.push(
          '**Tarefas relacionadas**',
          '',
          ...tarefa.relacionados.flatMap((id) => {
            const relacionada = tarefasPorId.get(id);
            return relacionada ? [`- ${linkTarefa(relacionada)}`] : [];
          }),
          '',
        );
      }
    }
  }
  return linhas.join('\n');
}
