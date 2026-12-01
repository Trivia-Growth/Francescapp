/// <reference types="vite/client" />

import { createElement, Fragment, type ReactElement } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { BuscaPacientesLocal, correspondeBuscaPacienteLocal } from './busca-pacientes-local';
import { Confirmacoes, confirmar, confirmarDescarte } from './confirmacao';
import { classesBotao, type PesoBotao } from './componentes/ui/botao.js';
import { classeControle, classesCampo } from './componentes/ui/campo.js';
import { paraVisivel } from './componentes/ui/data-civil.js';
import { juntar } from './componentes/ui/juntar.js';

import { objetivoSchema, type Objetivo } from '../packages/contracts/src/plano-cuidado';
import { validarTarefaPlano } from '../packages/cadastro/src/tarefa-plano';
import { TelaRelatoTextual } from './relato-textual';
import { ResumoCasoLocal } from './resumo-caso-local';
import { LinhaTempoLocal } from './linha-tempo-local';
import { EncaminhamentosLocais, type EncaminhamentoLocal } from './encaminhamentos-local';
import { OrientacoesLocais, type OrientacaoLocal } from './orientacoes-local';
import { RelacoesLocais, type PessoaReferenciaLocal } from './relacoes-locais';
import { EvolucoesLocais, type EvolucaoLocal } from './evolucoes-locais';
import { TelaDocumentosLocais, type DocumentoLocal } from './documentos-locais';
import { PainelPendenciasLocal, type DadosPainelPendenciasLocal } from './painel-pendencias-local';
import type { RelatoTextual } from '../packages/contracts/src/relato-textual';

// Prévia isolada: usa somente o servidor local de feedback.
if (import.meta.env.DEV && window.location.hostname === 'localhost') {
  const elemento = <T extends HTMLElement>(id: string): T => {
    const item = document.getElementById(id);
    if (!item) throw new Error('Elemento da demonstração indisponível.');
    return item as T;
  };
  /* O HTML da prévia é dono destes nós: as classes das primitivas entram antes de qualquer
     clonagem (o modelo da anamnese) e antes de as ilhas React desenharem nos contêineres. */
  const BOTAO = classesBotao({ className: 'justify-self-start' });
  const CAMPO = classesCampo();
  // A área de texto segue `AreaTexto`: cantos de campo, não pílula, e altura ajustável.
  const AREA = juntar(classeControle, 'resize-y');
  for (const botao of document.querySelectorAll<HTMLElement>('[data-peso]'))
    botao.className = juntar(
      classesBotao({
        peso: botao.dataset.peso as PesoBotao,
        largo: botao.dataset.largo !== undefined,
      }),
      botao.className,
    );
  for (const controle of document.querySelectorAll<HTMLElement>(
    'main input:not([type="checkbox"]):not([type="radio"]), main select',
  ))
    controle.className = juntar(CAMPO, controle.className);
  for (const area of document.querySelectorAll<HTMLElement>('main textarea'))
    area.className = juntar(AREA, area.className);
  for (const lista of document.querySelectorAll<HTMLElement>('[data-lista]'))
    lista.className =
      'm-0 grid min-w-0 list-none gap-sistema-3 p-0 empty:hidden [&>li]:grid [&>li]:min-w-0 [&>li]:justify-items-start [&>li]:gap-sistema-2 [&>li]:rounded-superficie [&>li]:border [&>li]:border-sistema-divisor [&>li]:bg-sistema-superficie [&>li]:p-sistema-4 [&_h3]:m-0 [&_h3]:font-sans [&_h3]:text-item [&_p]:m-0 [&_p]:wrap-anywhere [&_p]:text-corpo [&_details]:text-corpo';
  /** A data ISO da prévia aparece como dd/mm/aaaa; o que não for data civil fica como está. */
  const dataVisivel = (iso: string) => paraVisivel(iso) || iso;
  const arvore = createRoot(elemento('demonstracao-react'));
  const paineis = new Map<string, ReactElement>();
  let visita = 0;
  function desenharDemonstracao() {
    flushSync(() =>
      arvore.render([
        createElement(Confirmacoes, { key: 'confirmacoes' }),
        ...[...paineis].map(([id, conteudo]) => createPortal(conteudo, elemento(id), id)),
      ]),
    );
  }
  desenharDemonstracao();

  function desenharPrevia(id: string, tela: ReactElement | null) {
    if (tela) paineis.set(id, createElement(Fragment, { key: ++visita }, tela));
    else paineis.delete(id);
    desenharDemonstracao();
  }

  /** A prévia perguntava pelo navegador: o diálogo nativo cobria a página e a tela
   *  parecia travada. Aqui a pergunta é a mesma da aplicação, desenhada no conteúdo. */
  const confirmarDescarteDaPrevia = () => confirmarDescarte('as alterações não guardadas');
  const login = elemento('login-view');
  const pacientes = elemento('patients-view');
  const telaRelato = elemento('relato-view');
  elemento('open-relato').addEventListener('click', () => {
    elemento('relato-back').textContent = 'Voltar ao acesso';
    desenharPrevia('relato-content', createElement(TelaRelatoTextual, { bloqueado: false }));
    const form = elemento('relato-content').querySelector('form');
    form?.addEventListener('input', () => formulariosAlterados.add(form));
    login.hidden = true;
    telaRelato.hidden = false;
    elemento('relato-title').focus();
  });
  elemento('relato-back').addEventListener('click', () => {
    void (async () => {
      const form = elemento('relato-content').querySelector('form');
      if (form && formulariosAlterados.has(form) && !(await confirmarDescarteDaPrevia())) return;
      if (form) formulariosAlterados.delete(form);
      desenharPrevia('relato-content', null);
      telaRelato.hidden = true;
      if (selecionado) {
        selecionado = undefined;
        pacientes.hidden = false;
        elemento('patients-title').focus();
      } else {
        login.hidden = false;
        elemento('open-relato').focus();
      }
      elemento('relato-list').replaceChildren();
      elemento('relato-patient').textContent = '';
    })();
  });
  const acoes = elemento('session-actions');
  const tabela = elemento('patients-table');
  const corpo = elemento<HTMLTableSectionElement>('patients-body');
  const vazio = elemento('list-empty');
  const formulario = elemento<HTMLFormElement>('create-form');
  const nome = elemento<HTMLInputElement>('patient-name');
  const preferencia = elemento<HTMLInputElement>('preferred-name');
  const nascimento = elemento<HTMLInputElement>('birth-date');
  const telefone = elemento<HTMLInputElement>('patient-phone');
  const email = elemento<HTMLInputElement>('patient-email');
  type RespostaLocal = {
    secao: string;
    campo: string;
    estado: string;
    valor: string;
    fonte: string;
    data: string;
  };
  type Anamnese = RespostaLocal[] | Omit<RespostaLocal, 'secao' | 'campo'>;
  const anamneses = new Map<string, Anamnese>();
  type Tarefa = {
    descricao: string;
    responsavel: string;
    prazo: string;
    prioridade: string;
    estado: string;
    acaoOuJustificativa: string;
    objetivoId?: string;
  };
  const tarefas = new Map<string, Tarefa[]>();
  const revisoes = new Map<string, number>();
  const relatos = new Map<string, RelatoTextual[]>();
  const chaveOperacao = (id: string) => `relato-pendente:${id}`;
  const formulariosAlterados = new Set<HTMLFormElement>();
  const telaObjetivos = elemento('goals-view');
  const telaDocumentos = elemento('documents-view');
  const telaEncaminhamentos = elemento('referrals-view');
  const telaOrientacoes = elemento('guidance-view');
  const telaEvolucoes = elemento('evolutions-view');
  const telaRelacoes = elemento('relations-view');
  const relacoes = new Map<string, PessoaReferenciaLocal[]>();
  let salvandoRelacao = false;
  const evolucoes = new Map<string, EvolucaoLocal[]>();
  let salvandoEvolucao = false;
  const orientacoes = new Map<string, OrientacaoLocal[]>();
  let salvandoOrientacao = false;
  const encaminhamentos = new Map<string, EncaminhamentoLocal[]>();
  let salvandoEncaminhamento = false;
  const documentos = new Map<string, DocumentoLocal[]>();
  let salvandoDocumento = false;
  const formularioObjetivo = elemento<HTMLFormElement>('goal-form');
  type ObjetivoLocal = Objetivo & {
    id: string;
    historico?: { objetivo: Objetivo; motivo: string }[];
  };
  const objetivos = new Map<string, ObjetivoLocal[]>();
  let objetivoEmRevisao: number | undefined;
  let revisaoDesatualizada = false;
  let salvandoObjetivo = false;
  type Compromisso = {
    descricao: string;
    profissional: string;
    data: string;
    hora: string;
    duracao: number;
    local: string;
    participantes: string;
    estado: 'agendado' | 'cancelado';
  };
  const agenda = new Map<string, Compromisso[]>();
  const telaAgenda = elemento('agenda-view');
  const telaAgendaGeral = elemento('general-agenda-view');
  let origemAgendaGeral = false;
  const telaResumo = elemento('summary-view');
  const formularioAgenda = elemento<HTMLFormElement>('agenda-form');
  let compromissoEmEdicao: number | undefined;
  let salvandoAgenda = false;
  const telaTarefas = elemento('tasks-view');
  const formularioTarefa = elemento<HTMLFormElement>('task-form');
  const descricaoTarefa = elemento<HTMLInputElement>('task-description');
  const responsavelTarefa = elemento<HTMLInputElement>('task-responsible');
  const prazoTarefa = elemento<HTMLInputElement>('task-deadline');
  const prioridadeTarefa = elemento<HTMLInputElement>('task-priority');
  const estadoTarefa = elemento<HTMLSelectElement>('task-status');
  const acaoTarefa = elemento<HTMLTextAreaElement>('task-action');
  const rotulosEstado: Record<string, string> = {
    pendente: 'Pendente',
    em_andamento: 'Em andamento',
    concluida: 'Concluída',
    cancelada: 'Cancelada',
  };
  let selecionado: string | undefined;
  let geracaoNavegacao = 0;
  const exibirTela = (tela: HTMLElement) => {
    for (const item of [
      pacientes,
      anamnese,
      telaTarefas,
      telaObjetivos,
      telaRelato,
      telaAgenda,
      telaAgendaGeral,
      telaResumo,
      telaDocumentos,
      telaEncaminhamentos,
      telaOrientacoes,
      telaEvolucoes,
      telaRelacoes,
    ])
      item.hidden = item !== tela;
  };
  let anamneseAlterada = false;
  const anamnese = elemento('anamnese-view');
  type Paciente = {
    id: string;
    name: string;
    preferredName?: string;
    birthDate?: string;
    phone?: string;
    email?: string;
    revision?: number;
    situacao?: 'entrada' | 'ativo' | 'pausado' | 'encerrado' | 'transferido';
    historicoSituacao?: {
      situacao: 'entrada' | 'ativo' | 'pausado' | 'encerrado' | 'transferido';
      data: string;
      motivo: string;
    }[];
  };
  let editando: Paciente | undefined;
  let salvandoCadastro = false;
  let geracaoCadastros = 0;
  let geracaoPendencias = 0;
  let registros: Paciente[] = [];
  let csrfToken = '';
  let telaInterrompida: HTMLElement | undefined;
  const requisitar = async (caminho: string, opcoes?: RequestInit) => {
    const resposta = await fetch(`/api/local-feedback${caminho}`, opcoes);
    if (resposta.status === 401 && caminho !== '/login') {
      geracaoNavegacao++;
      geracaoPendencias++;
      telaInterrompida = [
        pacientes,
        anamnese,
        telaTarefas,
        telaObjetivos,
        telaRelato,
        telaAgenda,
        telaAgendaGeral,
        telaResumo,
        telaDocumentos,
        telaEncaminhamentos,
        telaOrientacoes,
        telaEvolucoes,
        telaRelacoes,
      ].find((tela) => !tela.hidden);
      pacientes.hidden = true;
      anamnese.hidden = true;
      telaTarefas.hidden = true;
      telaObjetivos.hidden = true;
      telaRelato.hidden = true;
      telaAgenda.hidden = true;
      telaAgendaGeral.hidden = true;
      telaResumo.hidden = true;
      telaDocumentos.hidden = true;
      telaEncaminhamentos.hidden = true;
      telaOrientacoes.hidden = true;
      telaEvolucoes.hidden = true;
      telaRelacoes.hidden = true;
      acoes.hidden = true;
      login.hidden = false;
      csrfToken = '';
      elemento('login-feedback').textContent =
        'Sessão encerrada. Entre novamente para continuar; rascunhos temporários permanecem nesta página até recarregá-la.';
      elemento('login-title').focus();
    }
    if (!resposta.ok) throw new Error(String(resposta.status));
    return resposta;
  };
  const carregar = async () => {
    const geracao = ++geracaoCadastros;
    try {
      const resposta = await requisitar('/patients');
      const pacientesCarregados = ((await resposta.json()) as { patients: Paciente[] }).patients;
      if (geracao !== geracaoCadastros) return;
      registros = pacientesCarregados;
      atualizar();
      void carregarPendencias();
      elemento('workspace-feedback').textContent = '';
    } catch {
      elemento('workspace-feedback').textContent =
        'Não foi possível carregar os cadastros. Confira a conexão e tente atualizar.';
    }
  };
  const bloquearFormulario = (form: HTMLFormElement, bloqueado: boolean) => {
    for (const controle of form.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
    >('input, select, textarea, button'))
      controle.disabled = bloqueado;
  };
  const bloquearTelaTarefas = () => {
    const controles = [
      ...telaTarefas.querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
      >('input, select, textarea, button'),
    ];
    const estados = controles.map((controle) => controle.disabled);
    for (const controle of controles) controle.disabled = true;
    return () =>
      controles.forEach((controle, indice) => {
        controle.disabled = estados[indice] ?? false;
      });
  };
  const carregarPrevia = async (id: string, geracao?: number) => {
    const resposta = await requisitar(`/patients/${id}/preview`);
    const previa = (await resposta.json()) as {
      revision: number;
      anamnese: Anamnese | null;
      tarefas: Tarefa[];
      objetivos?: ObjetivoLocal[];
      relatos?: RelatoTextual[];
      agenda?: Compromisso[];
      documentos?: DocumentoLocal[];
      encaminhamentos?: EncaminhamentoLocal[];
      orientacoes?: OrientacaoLocal[];
      evolucoes?: EvolucaoLocal[];
      relacoes?: PessoaReferenciaLocal[];
    };
    if (geracao !== undefined && geracao !== geracaoNavegacao) return;
    revisoes.set(id, previa.revision);
    if (previa.anamnese) anamneses.set(id, previa.anamnese);
    else anamneses.delete(id);
    tarefas.set(id, previa.tarefas);
    objetivos.set(id, previa.objetivos ?? []);
    relatos.set(id, previa.relatos ?? []);
    agenda.set(id, previa.agenda ?? []);
    documentos.set(id, previa.documentos ?? []);
    encaminhamentos.set(id, previa.encaminhamentos ?? []);
    orientacoes.set(id, previa.orientacoes ?? []);
    evolucoes.set(id, previa.evolucoes ?? []);
    relacoes.set(id, previa.relacoes ?? []);
  };
  const salvarPrevia = async (
    id: string,
    type:
      | 'anamnese'
      | 'tarefas'
      | 'objetivos'
      | 'relatos'
      | 'agenda'
      | 'documentos'
      | 'encaminhamentos'
      | 'orientacoes'
      | 'evolucoes'
      | 'relacoes',
    value:
      | Anamnese
      | Tarefa[]
      | ObjetivoLocal[]
      | RelatoTextual[]
      | Compromisso[]
      | DocumentoLocal[]
      | EncaminhamentoLocal[]
      | OrientacaoLocal[]
      | EvolucaoLocal[]
      | PessoaReferenciaLocal[],
  ) => {
    const resposta = await requisitar(`/patients/${id}/preview`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ type, value, revision: revisoes.get(id) }),
    });
    const previa = (await resposta.json()) as { revision: number };
    revisoes.set(id, previa.revision);
  };
  let buscaPaciente = '';
  const filtroSituacao = elemento<HTMLSelectElement>('patient-situation-filter');
  const rotulosSituacao: Record<NonNullable<Paciente['situacao']>, string> = {
    entrada: 'Entrada',
    ativo: 'Ativo',
    pausado: 'Pausado',
    encerrado: 'Encerrado',
    transferido: 'Transferido',
  };
  const atualizar = () => {
    corpo.replaceChildren();
    const resultados = registros.filter(
      (registro) =>
        correspondeBuscaPacienteLocal(registro, buscaPaciente) &&
        (filtroSituacao.value === 'todos' || (registro.situacao ?? '') === filtroSituacao.value),
    );
    for (const registro of resultados) {
      const linha = corpo.insertRow();
      linha.insertCell().textContent = registro.name;
      const celulaPreferencia = linha.insertCell();
      celulaPreferencia.dataset.rotulo = 'Nome de preferência: ';
      celulaPreferencia.textContent = registro.preferredName || '—';
      const abrir = document.createElement('button');
      abrir.type = 'button';
      abrir.className = BOTAO;
      abrir.textContent = 'Abrir anamnese';
      abrir.setAttribute('aria-label', `Abrir anamnese de ${registro.name}`);
      abrir.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          await carregarPrevia(registro.id, geracao);
        } catch {
          if (geracao !== geracaoNavegacao) return;
          elemento('workspace-feedback').textContent =
            'Não foi possível carregar a prévia. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        anamneseAlterada = false;
        const salvo = anamneses.get(registro.id);
        desenharCampos(
          salvo
            ? Array.isArray(salvo)
              ? salvo
              : [{ secao: 'Exemplo', campo: 'Exemplo', ...salvo }]
            : [
                {
                  secao: 'Exemplo',
                  campo: 'Exemplo',
                  estado: 'pendente',
                  valor: '',
                  fonte: '',
                  data: '',
                },
              ],
        );
        elemento('anamnese-patient').textContent = registro.name;
        elemento('anamnese-feedback').textContent = '';
        atualizarProgresso();
        exibirTela(anamnese);
        elemento('anamnese-title').focus();
      });
      const abrirDocumentos = document.createElement('button');
      abrirDocumentos.type = 'button';
      abrirDocumentos.className = BOTAO;
      abrirDocumentos.textContent = 'Abrir documentos';
      abrirDocumentos.setAttribute('aria-label', `Abrir documentos de ${registro.name}`);
      abrirDocumentos.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        let anexos: { id: string; name: string; size: number }[];
        try {
          await carregarPrevia(registro.id, geracao);
          const resposta = await requisitar(`/patients/${registro.id}/attachments`);
          anexos = ((await resposta.json()) as { attachments: typeof anexos }).attachments;
        } catch {
          if (geracao === geracaoNavegacao)
            elemento('workspace-feedback').textContent =
              'Não foi possível carregar a prévia. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        const itens = documentos.get(registro.id) ?? [];
        desenharPrevia(
          'documents-content',
          createElement(TelaDocumentosLocais, {
            dados: {
              documentos: itens,
              anexos,
              urlAnexo: (id) => `/api/local-feedback/patients/${registro.id}/attachments/${id}`,
              aoAnexar: async (arquivo) => {
                salvandoDocumento = true;
                try {
                  const bytes = new Uint8Array(await arquivo.arrayBuffer());
                  let binario = '';
                  for (const byte of bytes) binario += String.fromCharCode(byte);
                  const resposta = await requisitar(`/patients/${registro.id}/attachments`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                    body: JSON.stringify({ name: arquivo.name, content: btoa(binario) }),
                  });
                  return (
                    (await resposta.json()) as {
                      attachment: { id: string; name: string; size: number };
                    }
                  ).attachment;
                } finally {
                  salvandoDocumento = false;
                }
              },
              aoRegistrar: async (documento) => {
                salvandoDocumento = true;
                try {
                  await salvarPrevia(registro.id, 'documentos', [...itens, documento]);
                  documentos.set(registro.id, itens);
                  const form = elemento('documents-content').querySelector('form');
                  if (form) formulariosAlterados.delete(form);
                } finally {
                  salvandoDocumento = false;
                }
              },
            },
          }),
        );
        const form = elemento('documents-content').querySelector('form');
        form?.addEventListener('input', () => formulariosAlterados.add(form));
        elemento('documents-patient').textContent = registro.name;
        exibirTela(telaDocumentos);
        elemento('documents-title').focus();
      });
      const abrirEncaminhamentos = document.createElement('button');
      abrirEncaminhamentos.type = 'button';
      abrirEncaminhamentos.className = BOTAO;
      abrirEncaminhamentos.textContent = 'Abrir encaminhamentos';
      abrirEncaminhamentos.setAttribute('aria-label', `Abrir encaminhamentos de ${registro.name}`);
      abrirEncaminhamentos.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          await carregarPrevia(registro.id, geracao);
        } catch {
          if (geracao === geracaoNavegacao)
            elemento('workspace-feedback').textContent =
              'Não foi possível carregar a prévia. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        const itens = encaminhamentos.get(registro.id) ?? [];
        const salvar = async (atualizados: EncaminhamentoLocal[]) => {
          salvandoEncaminhamento = true;
          try {
            await salvarPrevia(registro.id, 'encaminhamentos', atualizados);
            encaminhamentos.set(registro.id, atualizados);
            const form = elemento('referrals-content').querySelector('form');
            if (form) formulariosAlterados.delete(form);
          } finally {
            salvandoEncaminhamento = false;
          }
        };
        desenharPrevia(
          'referrals-content',
          createElement(EncaminhamentosLocais, {
            dados: {
              encaminhamentos: itens,
              aoRegistrar: async (dados) => {
                const item = { ...dados, id: crypto.randomUUID() };
                await salvar([...itens, item]);
                return item;
              },
              aoAtualizar: async (id, dados) => {
                await salvar(itens.map((item) => (item.id === id ? { ...dados, id } : item)));
              },
            },
          }),
        );
        const form = elemento('referrals-content').querySelector('form');
        form?.addEventListener('input', () => formulariosAlterados.add(form));
        elemento('referrals-patient').textContent = registro.name;
        exibirTela(telaEncaminhamentos);
        elemento('referrals-title').focus();
      });
      const abrirOrientacoes = document.createElement('button');
      abrirOrientacoes.type = 'button';
      abrirOrientacoes.className = BOTAO;
      abrirOrientacoes.textContent = 'Abrir orientações';
      abrirOrientacoes.setAttribute('aria-label', `Abrir orientações de ${registro.name}`);
      abrirOrientacoes.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          await carregarPrevia(registro.id, geracao);
        } catch {
          if (geracao === geracaoNavegacao)
            elemento('workspace-feedback').textContent =
              'Não foi possível carregar a prévia. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        desenharPrevia(
          'guidance-content',
          createElement(OrientacoesLocais, {
            dados: {
              orientacoes: orientacoes.get(registro.id) ?? [],
              aoSalvar: async (atualizadas) => {
                salvandoOrientacao = true;
                try {
                  await salvarPrevia(registro.id, 'orientacoes', atualizadas);
                  orientacoes.set(registro.id, atualizadas);
                  const form = elemento('guidance-content').querySelector('form');
                  if (form) formulariosAlterados.delete(form);
                } finally {
                  salvandoOrientacao = false;
                }
              },
            },
            ehFamilia: false,
          }),
        );
        const form = elemento('guidance-content').querySelector('form');
        form?.addEventListener('input', () => formulariosAlterados.add(form));
        elemento('guidance-patient').textContent = registro.name;
        exibirTela(telaOrientacoes);
        elemento('guidance-title').focus();
      });
      const abrirEvolucoes = document.createElement('button');
      abrirEvolucoes.type = 'button';
      abrirEvolucoes.className = BOTAO;
      abrirEvolucoes.textContent = 'Abrir evoluções';
      abrirEvolucoes.setAttribute('aria-label', `Abrir evoluções de ${registro.name}`);
      abrirEvolucoes.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          await carregarPrevia(registro.id, geracao);
        } catch {
          if (geracao === geracaoNavegacao)
            elemento('workspace-feedback').textContent =
              'Não foi possível carregar a prévia. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        desenharPrevia(
          'evolutions-content',
          createElement(EvolucoesLocais, {
            dados: {
              evolucoes: evolucoes.get(registro.id) ?? [],
              aoSalvar: async (atualizadas) => {
                salvandoEvolucao = true;
                try {
                  await salvarPrevia(registro.id, 'evolucoes', atualizadas);
                  evolucoes.set(registro.id, atualizadas);
                  const form = elemento('evolutions-content').querySelector('form');
                  if (form) formulariosAlterados.delete(form);
                } finally {
                  salvandoEvolucao = false;
                }
              },
            },
          }),
        );
        const form = elemento('evolutions-content').querySelector('form');
        form?.addEventListener('input', () => formulariosAlterados.add(form));
        elemento('evolutions-patient').textContent = registro.name;
        exibirTela(telaEvolucoes);
        elemento('evolutions-title').focus();
      });
      const abrirRelacoes = document.createElement('button');
      abrirRelacoes.type = 'button';
      abrirRelacoes.className = BOTAO;
      abrirRelacoes.textContent = 'Abrir pessoas de referência';
      abrirRelacoes.setAttribute('aria-label', `Abrir pessoas de referência de ${registro.name}`);
      abrirRelacoes.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          await carregarPrevia(registro.id, geracao);
        } catch {
          if (geracao === geracaoNavegacao)
            elemento('workspace-feedback').textContent =
              'Não foi possível carregar a prévia. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        let itens = relacoes.get(registro.id) ?? [];
        const salvar = async (atualizados: PessoaReferenciaLocal[]) => {
          salvandoRelacao = true;
          try {
            await salvarPrevia(registro.id, 'relacoes', atualizados);
            itens = atualizados;
            relacoes.set(registro.id, atualizados);
            const form = elemento('relations-content').querySelector('form');
            if (form) formulariosAlterados.delete(form);
          } finally {
            salvandoRelacao = false;
          }
        };
        desenharPrevia(
          'relations-content',
          createElement(RelacoesLocais, {
            dados: {
              pessoas: itens,
              aoLimpar: () => {
                const form = elemento('relations-content').querySelector('form');
                if (form) formulariosAlterados.delete(form);
              },
              aoRegistrar: async (dados) => {
                const item = { ...dados, id: crypto.randomUUID() };
                await salvar([...itens, item]);
                return item;
              },
              aoAtualizar: async (id, dados) => {
                await salvar(itens.map((item) => (item.id === id ? { ...dados, id } : item)));
              },
            },
          }),
        );
        const form = elemento('relations-content').querySelector('form');
        form?.addEventListener('input', () => formulariosAlterados.add(form));
        elemento('relations-patient').textContent = registro.name;
        exibirTela(telaRelacoes);
        elemento('relations-title').focus();
      });
      const abrirResumo = document.createElement('button');
      abrirResumo.type = 'button';
      abrirResumo.className = BOTAO;
      abrirResumo.textContent = 'Abrir resumo';
      abrirResumo.setAttribute('aria-label', `Abrir resumo de ${registro.name}`);
      abrirResumo.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          await carregarPrevia(registro.id, geracao);
        } catch {
          if (geracao !== geracaoNavegacao) return;
          elemento('workspace-feedback').textContent =
            'Não foi possível carregar o resumo. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        desenharPrevia(
          'summary-content',
          createElement(ResumoCasoLocal, {
            dados: {
              paciente: registro,
              anamnese: anamneses.get(registro.id) ?? null,
              tarefas: tarefas.get(registro.id) ?? [],
              objetivos: objetivos.get(registro.id) ?? [],
              relatos: relatos.get(registro.id) ?? [],
              encaminhamentos: encaminhamentos.get(registro.id) ?? [],
              orientacoes: orientacoes.get(registro.id) ?? [],
              pessoasReferencia: relacoes.get(registro.id) ?? [],
            },
          }),
        );
        desenharPrevia(
          'summary-timeline',
          createElement(LinhaTempoLocal, {
            dados: {
              relatos: relatos.get(registro.id) ?? [],
              tarefas: tarefas.get(registro.id) ?? [],
              compromissos: agenda.get(registro.id) ?? [],
              evolucoes: evolucoes.get(registro.id) ?? [],
            },
          }),
        );
        elemento('summary-patient').textContent = registro.name;
        exibirTela(telaResumo);
        elemento('summary-title').focus();
      });
      const abrirAgenda = document.createElement('button');
      abrirAgenda.type = 'button';
      abrirAgenda.className = BOTAO;
      abrirAgenda.textContent = 'Abrir agenda';
      abrirAgenda.setAttribute('aria-label', `Abrir agenda de ${registro.name}`);
      abrirAgenda.addEventListener('click', () => void abrirAgendaPaciente(registro, false));
      const abrirTarefas = document.createElement('button');
      abrirTarefas.type = 'button';
      abrirTarefas.className = BOTAO;
      abrirTarefas.textContent = 'Abrir tarefas';
      abrirTarefas.setAttribute('aria-label', `Abrir tarefas de ${registro.name}`);
      abrirTarefas.addEventListener('click', () => void abrirTarefasPaciente(registro));
      const abrirObjetivos = document.createElement('button');
      abrirObjetivos.type = 'button';
      abrirObjetivos.className = BOTAO;
      abrirObjetivos.textContent = 'Abrir plano';
      abrirObjetivos.setAttribute('aria-label', `Abrir plano de ${registro.name}`);
      abrirObjetivos.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          await carregarPrevia(registro.id, geracao);
        } catch {
          if (geracao !== geracaoNavegacao) return;
          elemento('workspace-feedback').textContent =
            'Não foi possível carregar a prévia. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        formularioObjetivo.reset();
        objetivoEmRevisao = undefined;
        revisaoDesatualizada = false;
        elemento('goal-reason-field').hidden = true;
        elemento('goal-form-title').textContent = 'Cadastrar objetivo';
        elemento('goal-feedback').textContent = '';
        elemento('goals-patient').textContent = registro.name;
        atualizarObjetivos();
        exibirTela(telaObjetivos);
        elemento('goals-title').focus();
      });
      const abrirRelato = document.createElement('button');
      abrirRelato.type = 'button';
      abrirRelato.className = BOTAO;
      abrirRelato.textContent = 'Abrir relatos';
      abrirRelato.setAttribute('aria-label', `Abrir relatos de ${registro.name}`);
      abrirRelato.addEventListener('click', async () => {
        const geracao = ++geracaoNavegacao;
        try {
          if (!navigator.locks) throw new Error('locks indisponíveis');
          await navigator.locks.request(chaveOperacao(registro.id), async () => {
            await carregarPrevia(registro.id, geracao);
            if (geracao !== geracaoNavegacao) return;
            const pendente = localStorage.getItem(chaveOperacao(registro.id));
            if (pendente) {
              const resposta = await requisitar(`/patients/${registro.id}/preview`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify({ operationId: pendente }),
              });
              const resultado = (await resposta.json()) as {
                revision: number;
                relatos?: RelatoTextual[];
                operacoesRelato?: string[];
                operacoesRelatoCanceladas?: string[];
              };
              if (
                !resultado.operacoesRelato?.includes(pendente) &&
                !resultado.operacoesRelatoCanceladas?.includes(pendente)
              )
                throw new Error('reconciliação inconclusiva');
              if (geracao !== geracaoNavegacao) return;
              revisoes.set(registro.id, resultado.revision);
              relatos.set(registro.id, resultado.relatos ?? []);
              localStorage.removeItem(chaveOperacao(registro.id));
            }
          });
        } catch {
          if (geracao !== geracaoNavegacao) return;
          elemento('workspace-feedback').textContent =
            'Não foi possível carregar a prévia com segurança. Tente novamente.';
          return;
        }
        if (geracao !== geracaoNavegacao) return;
        selecionado = registro.id;
        const lista = elemento('relato-list');
        const atualizarRelatos = () => {
          lista.replaceChildren();
          for (const relato of relatos.get(registro.id) ?? []) {
            const item = document.createElement('li');
            item.textContent = `${relato.dataAcontecimento}: ${relato.descricao} · Categoria: ${relato.categoria || 'Não informada'} · Contexto: ${relato.contexto || 'Não informado'} · Ação: ${relato.acaoTomada || 'Não informada'} · Solicitação de retorno: ${relato.solicitacaoRetorno ? 'Sim' : 'Não'}`;
            lista.append(item);
          }
        };
        atualizarRelatos();
        desenharPrevia(
          'relato-content',
          createElement(TelaRelatoTextual, {
            salvar: async (relato) => {
              const voltar = elemento<HTMLButtonElement>('relato-back');
              voltar.disabled = true;
              try {
                await navigator.locks.request(chaveOperacao(registro.id), async () => {
                  const chave = chaveOperacao(registro.id);
                  if (localStorage.getItem(chave)) throw new Error('pendente');
                  const operacao = crypto.randomUUID();
                  localStorage.setItem(chave, operacao);
                  try {
                    const resposta = await requisitar(`/patients/${registro.id}/preview`, {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                      body: JSON.stringify({
                        type: 'relatos',
                        value: [relato],
                        revision: revisoes.get(registro.id),
                        operationId: operacao,
                      }),
                    });
                    const previa = (await resposta.json()) as {
                      revision: number;
                      relatos: RelatoTextual[];
                    };
                    revisoes.set(registro.id, previa.revision);
                    relatos.set(registro.id, previa.relatos);
                    localStorage.removeItem(chave);
                    atualizarRelatos();
                    const form = elemento('relato-content').querySelector('form');
                    if (form) formulariosAlterados.delete(form);
                  } catch (erro) {
                    if (
                      erro instanceof Error &&
                      ['400', '401', '403', '404', '409'].includes(erro.message)
                    )
                      localStorage.removeItem(chave);
                    throw erro;
                  }
                });
              } finally {
                voltar.disabled = false;
              }
            },
            bloqueado: Boolean(localStorage.getItem(chaveOperacao(registro.id))),
          }),
        );
        const formRelato = elemento('relato-content').querySelector('form');
        formRelato?.addEventListener('input', () => formulariosAlterados.add(formRelato));
        elemento('relato-patient').textContent = registro.name;
        elemento('relato-back').textContent = 'Voltar à lista';
        exibirTela(telaRelato);
        elemento('relato-title').focus();
      });
      const editar = document.createElement('button');
      editar.type = 'button';
      editar.className = BOTAO;
      editar.dataset.acao = 'editar-cadastro';
      editar.disabled = salvandoCadastro;
      editar.textContent = 'Editar cadastro';
      editar.setAttribute('aria-label', `Editar cadastro de ${registro.name}`);
      editar.addEventListener('click', () => {
        void (async () => {
          geracaoNavegacao++;
          if (salvandoCadastro) return;
          if (formulariosAlterados.has(formulario) && !(await confirmarDescarteDaPrevia())) return;
          if (salvandoCadastro) return;
          editando = registro;
          nome.value = registro.name;
          preferencia.value = registro.preferredName ?? '';
          nascimento.value = registro.birthDate ?? '';
          telefone.value = registro.phone ?? '';
          email.value = registro.email ?? '';
          elemento<HTMLSelectElement>('patient-situation').value = registro.situacao ?? '';
          elemento<HTMLTextAreaElement>('patient-situation-reason').value = '';
          elemento('patient-situation-fields').hidden = false;
          const historico = elemento('patient-situation-history');
          historico.replaceChildren();
          for (const evento of registro.historicoSituacao ?? []) {
            const item = document.createElement('li');
            item.textContent = `${evento.situacao} — ${new Date(evento.data).toLocaleString('pt-BR')}${evento.motivo ? ` — ${evento.motivo}` : ''}`;
            historico.append(item);
          }
          elemento('patient-situation-empty').hidden = historico.childElementCount > 0;
          elemento('create-title').textContent = 'Editar paciente';
          elemento('create-submit').textContent = 'Salvar alterações';
          elemento('cancel-edit').hidden = false;
          elemento('create-feedback').textContent = '';
          formulariosAlterados.delete(formulario);
          nome.focus();
        })();
      });
      const celulaSituacao = linha.insertCell();
      celulaSituacao.dataset.rotulo = 'Situação: ';
      celulaSituacao.textContent = registro.situacao
        ? rotulosSituacao[registro.situacao]
        : 'Não informada';
      const acoesLinha = document.createElement('div');
      acoesLinha.className = 'flex flex-wrap gap-sistema-2';
      acoesLinha.append(
        abrir,
        abrirResumo,
        abrirDocumentos,
        abrirEncaminhamentos,
        abrirOrientacoes,
        abrirEvolucoes,
        abrirRelacoes,
        abrirAgenda,
        abrirTarefas,
        abrirObjetivos,
        abrirRelato,
        editar,
      );
      linha.insertCell().append(acoesLinha);
    }
    tabela.hidden = resultados.length === 0;
    vazio.hidden = resultados.length !== 0;
    elemento('empty-description').textContent =
      buscaPaciente.trim() || filtroSituacao.value !== 'todos'
        ? 'Nenhum paciente encontrado para os filtros selecionados.'
        : 'Nenhum cadastro disponível para seu acesso.';
    elemento('list-status').textContent = `${resultados.length} pacientes fictícios nesta lista.`;
  };
  const abrirTarefasPaciente = async (registro: Paciente) => {
    const geracao = ++geracaoNavegacao;
    try {
      await carregarPrevia(registro.id, geracao);
    } catch {
      if (geracao !== geracaoNavegacao) return;
      elemento('workspace-feedback').textContent =
        'Não foi possível carregar a prévia. Tente novamente.';
      return;
    }
    if (geracao !== geracaoNavegacao) return;
    selecionado = registro.id;
    formularioTarefa.reset();
    elemento('task-feedback').textContent = '';
    elemento('tasks-patient').textContent = registro.name;
    atualizarTarefas();
    exibirTela(telaTarefas);
    elemento('tasks-title').focus();
  };
  const carregarPendencias = async () => {
    const geracao = ++geracaoPendencias;
    desenharPrevia('pending-panel', createElement(Fragment, null, 'Carregando pendências…'));
    try {
      const resposta = await requisitar('/pending-tasks');
      const dados = (await resposta.json()) as {
        patients: DadosPainelPendenciasLocal['pacientes'];
      };
      if (geracao !== geracaoPendencias) return;
      const agora = new Date();
      const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
      desenharPrevia(
        'pending-panel',
        createElement(PainelPendenciasLocal, {
          dados: {
            hoje,
            pacientes: dados.patients,
            abrirTarefas: (id) => {
              const registro = registros.find((item) => item.id === id);
              if (registro) void abrirTarefasPaciente(registro);
            },
          },
        }),
      );
    } catch {
      if (geracao !== geracaoPendencias) return;
      desenharPrevia(
        'pending-panel',
        createElement(
          Fragment,
          null,
          'Não foi possível carregar as pendências. Atualize a lista para tentar novamente.',
        ),
      );
    }
  };
  const abrirAgendaPaciente = async (registro: Paciente, daAgendaGeral: boolean) => {
    const geracao = ++geracaoNavegacao;
    try {
      await carregarPrevia(registro.id, geracao);
    } catch {
      if (geracao !== geracaoNavegacao) return;
      elemento(daAgendaGeral ? 'general-agenda-status' : 'workspace-feedback').textContent =
        'Não foi possível carregar a agenda. Tente novamente.';
      return;
    }
    if (geracao !== geracaoNavegacao) return;
    selecionado = registro.id;
    origemAgendaGeral = daAgendaGeral;
    formularioAgenda.reset();
    compromissoEmEdicao = undefined;
    elemento('agenda-form-title').textContent = 'Cadastrar compromisso';
    elemento('agenda-cancel-edit').hidden = true;
    elemento('agenda-feedback').textContent = '';
    elemento('agenda-patient').textContent = registro.name;
    elemento('agenda-back').textContent = daAgendaGeral
      ? 'Voltar à agenda geral'
      : 'Voltar à lista';
    atualizarAgenda();
    exibirTela(telaAgenda);
    elemento('agenda-title').focus();
  };
  const abrirAgendaGeral = async () => {
    const geracao = ++geracaoNavegacao;
    exibirTela(telaAgendaGeral);
    elemento('general-agenda-title').focus();
    const lista = elemento('general-agenda-list');
    lista.replaceChildren();
    elemento('general-agenda-status').textContent = 'Carregando compromissos…';
    try {
      const resposta = await requisitar('/agenda');
      const { appointments } = (await resposta.json()) as {
        appointments: (Pick<Compromisso, 'data' | 'hora' | 'descricao' | 'estado'> & {
          patientId: string;
          patientName: string;
        })[];
      };
      if (geracao !== geracaoNavegacao) return;
      appointments.sort((a, b) => `${a.data} ${a.hora}`.localeCompare(`${b.data} ${b.hora}`));
      elemento('general-agenda-status').textContent = appointments.length
        ? ''
        : 'Nenhum compromisso nesta prévia.';
      for (const item of appointments) {
        const linha = document.createElement('li');
        const resumo = document.createElement('p');
        resumo.textContent = `${dataVisivel(item.data)} às ${item.hora} · ${item.patientName} · ${item.descricao} · ${item.estado === 'cancelado' ? 'Cancelado' : 'Agendado'}`;
        const abrir = document.createElement('button');
        abrir.type = 'button';
        abrir.className = BOTAO;
        abrir.textContent = 'Abrir agenda do paciente';
        abrir.setAttribute('aria-label', `Abrir agenda de ${item.patientName}`);
        abrir.addEventListener(
          'click',
          () => void abrirAgendaPaciente({ id: item.patientId, name: item.patientName }, true),
        );
        linha.append(resumo, abrir);
        lista.append(linha);
      }
    } catch {
      if (geracao === geracaoNavegacao)
        elemento('general-agenda-status').textContent =
          'Não foi possível carregar os compromissos. Volte à lista e tente novamente.';
    }
  };
  elemento('open-general-agenda').addEventListener('click', () => void abrirAgendaGeral());
  elemento('general-agenda-back').addEventListener('click', () => {
    geracaoNavegacao++;
    exibirTela(pacientes);
    elemento('open-general-agenda').focus();
  });
  elemento('relations-back').addEventListener('click', () => {
    void (async () => {
      if (salvandoRelacao) return;
      const form = elemento('relations-content').querySelector('form');
      if (form && formulariosAlterados.has(form) && !(await confirmarDescarteDaPrevia())) return;
      if (salvandoRelacao) return;
      if (form) formulariosAlterados.delete(form);
      exibirTela(pacientes);
      elemento('patients-title').focus();
    })();
  });
  elemento('evolutions-back').addEventListener('click', () => {
    void (async () => {
      if (salvandoEvolucao) return;
      const form = elemento('evolutions-content').querySelector('form');
      if (form && formulariosAlterados.has(form) && !(await confirmarDescarteDaPrevia())) return;
      if (salvandoEvolucao) return;
      if (form) formulariosAlterados.delete(form);
      exibirTela(pacientes);
      elemento('patients-title').focus();
    })();
  });
  elemento('guidance-back').addEventListener('click', () => {
    void (async () => {
      if (salvandoOrientacao) return;
      const form = elemento('guidance-content').querySelector('form');
      if (form && formulariosAlterados.has(form) && !(await confirmarDescarteDaPrevia())) return;
      if (salvandoOrientacao) return;
      if (form) formulariosAlterados.delete(form);
      exibirTela(pacientes);
      elemento('patients-title').focus();
    })();
  });
  elemento('referrals-back').addEventListener('click', () => {
    void (async () => {
      if (salvandoEncaminhamento) return;
      const form = elemento('referrals-content').querySelector('form');
      if (form && formulariosAlterados.has(form) && !(await confirmarDescarteDaPrevia())) return;
      if (salvandoEncaminhamento) return;
      if (form) formulariosAlterados.delete(form);
      exibirTela(pacientes);
      elemento('patients-title').focus();
    })();
  });
  elemento('documents-back').addEventListener('click', () => {
    void (async () => {
      if (salvandoDocumento) return;
      const form = elemento('documents-content').querySelector('form');
      if (form && formulariosAlterados.has(form) && !(await confirmarDescarteDaPrevia())) return;
      if (salvandoDocumento) return;
      if (form) formulariosAlterados.delete(form);
      exibirTela(pacientes);
      elemento('patients-title').focus();
    })();
  });
  elemento('summary-back').addEventListener('click', () => {
    telaResumo.hidden = true;
    pacientes.hidden = false;
    elemento('patients-title').focus();
  });
  const campoAgenda = (nome: string) => elemento<HTMLInputElement>(`agenda-${nome}`);
  const limparAgenda = () => {
    formularioAgenda.reset();
    compromissoEmEdicao = undefined;
    formularioAgenda.querySelector('button[type="submit"]')?.removeAttribute('disabled');
    elemento('agenda-form-title').textContent = 'Cadastrar compromisso';
    elemento('agenda-cancel-edit').hidden = true;
    formulariosAlterados.delete(formularioAgenda);
  };
  const atualizarAgenda = () => {
    const lista = elemento('agenda-list');
    lista.replaceChildren();
    const itens = selecionado ? (agenda.get(selecionado) ?? []) : [];
    elemento('agenda-empty').hidden = itens.length > 0;
    for (const [indice, item] of itens.entries()) {
      const linha = document.createElement('li');
      const resumo = document.createElement('p');
      resumo.textContent = `${dataVisivel(item.data)} às ${item.hora} · ${item.descricao} · ${item.profissional} · ${item.duracao} min · ${item.local} · Participantes: ${item.participantes} · ${item.estado === 'cancelado' ? 'Cancelado' : 'Agendado'} · Origem: prévia local`;
      linha.append(resumo);
      if (item.estado === 'agendado') {
        const editar = document.createElement('button');
        editar.type = 'button';
        editar.className = BOTAO;
        editar.textContent = 'Editar';
        editar.setAttribute('aria-label', `Editar ${item.descricao}`);
        editar.addEventListener('click', () => {
          void (async () => {
            if (formulariosAlterados.has(formularioAgenda) && !(await confirmarDescarteDaPrevia()))
              return;
            compromissoEmEdicao = indice;
            for (const [nome, valor] of Object.entries({
              description: item.descricao,
              professional: item.profissional,
              date: item.data,
              time: item.hora,
              duration: item.duracao,
              location: item.local,
              participants: item.participantes,
            }))
              campoAgenda(nome).value = String(valor);
            elemento('agenda-form-title').textContent = 'Editar compromisso';
            elemento('agenda-cancel-edit').hidden = false;
            formulariosAlterados.delete(formularioAgenda);
            campoAgenda('description').focus();
          })();
        });
        const cancelar = document.createElement('button');
        cancelar.type = 'button';
        cancelar.className = BOTAO;
        cancelar.textContent = 'Cancelar compromisso';
        cancelar.setAttribute('aria-label', `Cancelar ${item.descricao}`);
        cancelar.addEventListener('click', async () => {
          if (salvandoAgenda || !selecionado) return;
          if (
            !(await confirmar({
              titulo: 'Cancelar este compromisso fictício?',
              detalhe: 'O compromisso sai da agenda desta prévia.',
              acao: 'Cancelar o compromisso',
              cancelar: 'Manter o compromisso',
            }))
          )
            return;
          if (formulariosAlterados.has(formularioAgenda) && !(await confirmarDescarteDaPrevia()))
            return;
          if (salvandoAgenda || !selecionado) return;
          const pacienteId = selecionado;
          const atualizados = itens.map((atual, posicao) =>
            posicao === indice ? { ...atual, estado: 'cancelado' as const } : atual,
          );
          salvandoAgenda = true;
          bloquearFormulario(formularioAgenda, true);
          elemento<HTMLButtonElement>('agenda-back').disabled = true;
          for (const botao of lista.querySelectorAll('button')) botao.disabled = true;
          try {
            await salvarPrevia(pacienteId, 'agenda', atualizados);
            agenda.set(pacienteId, atualizados);
            limparAgenda();
            atualizarAgenda();
            elemento('agenda-feedback').textContent =
              'Cancelamento salvo somente nesta prévia local.';
          } catch {
            elemento('agenda-feedback').textContent =
              'Não foi possível confirmar. Volte à lista e reabra a agenda para conferir.';
          } finally {
            salvandoAgenda = false;
            bloquearFormulario(formularioAgenda, false);
            elemento<HTMLButtonElement>('agenda-back').disabled = false;
            for (const botao of lista.querySelectorAll('button')) botao.disabled = false;
          }
        });
        const acoesCompromisso = document.createElement('div');
        acoesCompromisso.className = 'flex flex-wrap gap-sistema-2';
        acoesCompromisso.append(editar, cancelar);
        linha.append(acoesCompromisso);
      }
      lista.append(linha);
    }
  };
  elemento('agenda-back').addEventListener('click', () => {
    void (async () => {
      if (salvandoAgenda) return;
      if (formulariosAlterados.has(formularioAgenda) && !(await confirmarDescarteDaPrevia()))
        return;
      if (salvandoAgenda) return;
      limparAgenda();
      if (origemAgendaGeral) void abrirAgendaGeral();
      else {
        exibirTela(pacientes);
        elemento('patients-title').focus();
      }
    })();
  });
  elemento('agenda-cancel-edit').addEventListener('click', () => {
    void (async () => {
      if (formulariosAlterados.has(formularioAgenda) && !(await confirmarDescarteDaPrevia()))
        return;
      limparAgenda();
    })();
  });
  formularioAgenda.addEventListener('input', () => formulariosAlterados.add(formularioAgenda));
  formularioAgenda.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!selecionado || salvandoAgenda || !formularioAgenda.reportValidity()) return;
    const item: Compromisso = {
      descricao: campoAgenda('description').value.trim(),
      profissional: campoAgenda('professional').value.trim(),
      data: campoAgenda('date').value,
      hora: campoAgenda('time').value,
      duracao: Number(campoAgenda('duration').value),
      local: campoAgenda('location').value.trim(),
      participantes: campoAgenda('participants').value.trim(),
      estado: 'agendado',
    };
    if (!item.descricao || !item.profissional || !item.local || !item.participantes) {
      elemento('agenda-feedback').textContent = 'Preencha todos os campos.';
      return;
    }
    const pacienteId = selecionado;
    const itens = [...(agenda.get(pacienteId) ?? [])];
    const inicio = new Date(`${item.data}T${item.hora}`).getTime();
    const sobreposicao = itens.some(
      (outro, indice) =>
        indice !== compromissoEmEdicao &&
        outro.estado === 'agendado' &&
        inicio < new Date(`${outro.data}T${outro.hora}`).getTime() + outro.duracao * 60000 &&
        new Date(`${outro.data}T${outro.hora}`).getTime() < inicio + item.duracao * 60000,
    );
    if (
      sobreposicao &&
      !(await confirmar({
        titulo: 'Marcar mesmo com sobreposição nesta agenda fictícia?',
        detalhe: 'Outro compromisso agendado ocupa parte deste horário.',
        acao: 'Marcar assim mesmo',
        cancelar: 'Rever o horário',
      }))
    )
      return;
    if (compromissoEmEdicao === undefined) itens.push(item);
    else itens[compromissoEmEdicao] = item;
    salvandoAgenda = true;
    bloquearFormulario(formularioAgenda, true);
    elemento<HTMLButtonElement>('agenda-back').disabled = true;
    for (const botao of elemento('agenda-list').querySelectorAll('button')) botao.disabled = true;
    try {
      await salvarPrevia(pacienteId, 'agenda', itens);
      agenda.set(pacienteId, itens);
      limparAgenda();
      atualizarAgenda();
      elemento('agenda-feedback').textContent = 'Compromisso salvo somente nesta prévia local.';
    } catch {
      elemento('agenda-feedback').textContent =
        'Não foi possível confirmar. Preserve o rascunho e reabra a agenda para conferir antes de tentar novamente.';
    } finally {
      salvandoAgenda = false;
      bloquearFormulario(formularioAgenda, false);
      elemento<HTMLButtonElement>('agenda-back').disabled = false;
      for (const botao of elemento('agenda-list').querySelectorAll('button'))
        botao.disabled = false;
    }
  });
  const atualizarObjetivos = () => {
    const lista = elemento('goals-list');
    lista.replaceChildren();
    const itens = selecionado ? (objetivos.get(selecionado) ?? []) : [];
    elemento('goals-empty').hidden = itens.length > 0;
    for (const [indice, objetivo] of itens.entries()) {
      const item = document.createElement('li');
      const titulo = document.createElement('h3');
      titulo.textContent = objetivo.descricao;
      item.append(titulo);
      for (const texto of [
        `Área: ${objetivo.area}`,
        `Responsável: ${objetivo.responsavel}`,
        `Situação inicial: ${objetivo.situacaoInicial}`,
        `Como observar o progresso: ${objetivo.observacaoProgresso}`,
        `Revisão: ${dataVisivel(objetivo.dataRevisao)}`,
        `Estado: ${objetivo.estado}`,
      ]) {
        const detalhe = document.createElement('p');
        detalhe.textContent = texto;
        item.append(detalhe);
      }
      if (objetivo.historico?.length) {
        const historico = document.createElement('details');
        const resumo = document.createElement('summary');
        resumo.textContent = 'Histórico de revisões';
        historico.append(resumo);
        for (const [versao, anterior] of objetivo.historico.entries()) {
          const registro = document.createElement('p');
          registro.textContent = `Versão ${versao + 1}: ${anterior.objetivo.descricao} | Área: ${anterior.objetivo.area} | Responsável: ${anterior.objetivo.responsavel} | Situação inicial: ${anterior.objetivo.situacaoInicial} | Progresso: ${anterior.objetivo.observacaoProgresso} | Revisão: ${dataVisivel(anterior.objetivo.dataRevisao)} | Estado: ${anterior.objetivo.estado} | Motivo da alteração: ${anterior.motivo}`;
          historico.append(registro);
        }
        item.append(historico);
      }
      const revisar = document.createElement('button');
      revisar.type = 'button';
      revisar.className = BOTAO;
      revisar.disabled = salvandoObjetivo;
      revisar.textContent = 'Revisar objetivo';
      revisar.setAttribute('aria-label', `Revisar objetivo ${objetivo.descricao}`);
      revisar.addEventListener('click', () => {
        void (async () => {
          if (salvandoObjetivo) return;
          if (formulariosAlterados.has(formularioObjetivo) && !(await confirmarDescarteDaPrevia()))
            return;
          if (salvandoObjetivo) return;
          objetivoEmRevisao = indice;
          revisaoDesatualizada = false;
          const campos: Record<string, Exclude<keyof Objetivo, 'camposExtras'>> = {
            'goal-description': 'descricao',
            'goal-area': 'area',
            'goal-responsible': 'responsavel',
            'goal-initial': 'situacaoInicial',
            'goal-progress': 'observacaoProgresso',
            'goal-date': 'dataRevisao',
            'goal-status': 'estado',
          };
          for (const [id, chave] of Object.entries(campos))
            elemento<HTMLInputElement>(id).value = objetivo[chave];
          elemento<HTMLInputElement>('goal-reason').value = '';
          elemento('goal-reason-field').hidden = false;
          elemento('goal-form-title').textContent = 'Revisar objetivo';
          formulariosAlterados.delete(formularioObjetivo);
          elemento<HTMLInputElement>('goal-description').focus();
        })();
      });
      item.append(revisar);
      lista.append(item);
    }
  };
  elemento('goals-back').addEventListener('click', () => {
    void (async () => {
      if (temRascunho() && !(await confirmarDescarteDaPrevia())) return;
      formulariosAlterados.delete(formularioObjetivo);
      telaObjetivos.hidden = true;
      pacientes.hidden = false;
      elemento('patients-title').focus();
    })();
  });
  formularioObjetivo.addEventListener('input', () => formulariosAlterados.add(formularioObjetivo));
  formularioObjetivo.addEventListener('change', () => formulariosAlterados.add(formularioObjetivo));
  formularioObjetivo.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!selecionado || salvandoObjetivo) return;
    const campo = (id: string) => elemento<HTMLInputElement>(id).value;
    const resultado = objetivoSchema.safeParse({
      descricao: campo('goal-description'),
      area: campo('goal-area'),
      responsavel: campo('goal-responsible'),
      situacaoInicial: campo('goal-initial'),
      observacaoProgresso: campo('goal-progress'),
      dataRevisao: campo('goal-date'),
      estado: campo('goal-status'),
    });
    if (!resultado.success) {
      elemento('goal-feedback').textContent = 'Confira todos os campos e a data de revisão.';
      return;
    }
    const pacienteId = selecionado;
    if (revisaoDesatualizada) {
      elemento('goal-feedback').textContent =
        'Confira a lista e selecione novamente o objetivo antes de revisar.';
      return;
    }
    const anteriores = objetivos.get(pacienteId) ?? [];
    const motivo = campo('goal-reason').trim();
    if (objetivoEmRevisao !== undefined && !motivo) {
      elemento('goal-feedback').textContent = 'Informe o motivo da revisão.';
      return;
    }
    const itens = [...anteriores];
    if (objetivoEmRevisao === undefined) itens.push({ ...resultado.data, id: crypto.randomUUID() });
    else {
      const anterior = itens[objetivoEmRevisao];
      if (!anterior) return;
      const { historico = [], ...objetivoAnterior } = anterior;
      itens[objetivoEmRevisao] = {
        ...resultado.data,
        id: anterior.id,
        historico: [...historico, { objetivo: objetivoAnterior, motivo }],
      };
    }
    salvandoObjetivo = true;
    for (const botao of elemento('goals-list').querySelectorAll('button')) botao.disabled = true;
    bloquearFormulario(formularioObjetivo, true);
    elemento<HTMLButtonElement>('goals-back').disabled = true;
    try {
      await salvarPrevia(pacienteId, 'objetivos', itens);
      objetivos.set(pacienteId, itens);
      formularioObjetivo.reset();
      objetivoEmRevisao = undefined;
      revisaoDesatualizada = false;
      elemento('goal-reason-field').hidden = true;
      elemento('goal-form-title').textContent = 'Cadastrar objetivo';
      formulariosAlterados.delete(formularioObjetivo);
      atualizarObjetivos();
      elemento('goal-feedback').textContent = 'Objetivo fictício salvo nesta demonstração local.';
    } catch (erro) {
      if (erro instanceof Error && erro.message === '409') {
        try {
          await carregarPrevia(pacienteId);
          if (objetivoEmRevisao !== undefined) revisaoDesatualizada = true;
          atualizarObjetivos();
          elemento('goal-feedback').textContent =
            'A prévia foi alterada. Lista atualizada; confira se o objetivo já aparece antes de tentar novamente para evitar duplicação. Seu rascunho permanece no formulário.';
        } catch {
          elemento('goal-feedback').textContent =
            'Não foi possível atualizar a prévia. Seu rascunho permanece nesta página; confira a conexão e tente novamente.';
        }
      } else {
        try {
          await carregarPrevia(pacienteId);
          if (objetivoEmRevisao !== undefined) revisaoDesatualizada = true;
          atualizarObjetivos();
          elemento('goal-feedback').textContent =
            'Não foi possível confirmar o salvamento. Confira a lista atualizada antes de tentar novamente para evitar duplicar o objetivo. Seu rascunho permanece no formulário.';
        } catch {
          elemento('goal-feedback').textContent =
            'Não foi possível confirmar o salvamento nem atualizar a lista. Seu rascunho permanece nesta página; confira a lista antes de tentar novamente para evitar duplicar o objetivo.';
        }
      }
    } finally {
      salvandoObjetivo = false;
      for (const botao of elemento('goals-list').querySelectorAll('button')) botao.disabled = false;
      bloquearFormulario(formularioObjetivo, false);
      elemento<HTMLButtonElement>('goals-back').disabled = false;
    }
  });
  const atualizarTarefas = () => {
    const lista = elemento('tasks-list');
    lista.replaceChildren();
    const itens = selecionado ? (tarefas.get(selecionado) ?? []) : [];
    elemento('tasks-empty').hidden = itens.length > 0;
    const metas = selecionado ? (objetivos.get(selecionado) ?? []) : [];
    const preencherObjetivos = (select: HTMLSelectElement, id?: string) => {
      select.replaceChildren(new Option('Sem objetivo', ''));
      for (const meta of metas) select.add(new Option(meta.descricao, meta.id));
      select.value = id ?? '';
    };
    preencherObjetivos(elemento<HTMLSelectElement>('task-goal'));
    for (const tarefa of itens) {
      const item = document.createElement('li');
      const titulo = document.createElement('h3');
      titulo.textContent = tarefa.descricao;
      const detalhes = document.createElement('p');
      detalhes.textContent = `Responsável: ${tarefa.responsavel} · Prazo: ${dataVisivel(tarefa.prazo)} · Prioridade: ${tarefa.prioridade} · Estado: ${rotulosEstado[tarefa.estado]}`;
      const vinculo = document.createElement('p');
      const mostrarObjetivo = () => {
        vinculo.textContent =
          tarefa.objetivoId === undefined
            ? 'Objetivo: sem vínculo'
            : `Objetivo: ${metas.find((meta) => meta.id === tarefa.objetivoId)?.descricao ?? 'indisponível'}`;
      };
      mostrarObjetivo();
      const acao = document.createElement('p');
      acao.textContent = tarefa.acaoOuJustificativa
        ? `Ação ou justificativa: ${tarefa.acaoOuJustificativa}`
        : '';
      const form = document.createElement('form');
      form.className =
        'grid w-full min-w-0 max-w-formulario gap-sistema-3 [&>label]:grid [&>label]:grid-cols-1 [&>label]:gap-sistema-1 [&>label]:text-controle';
      const campos = [
        ['Descrição', 'descricao', 'text', 200],
        ['Responsável', 'responsavel', 'text', 200],
        ['Prazo', 'prazo', 'date', 0],
        ['Prioridade', 'prioridade', 'text', 200],
      ] as const;
      const entradas = campos.map(([rotulo, chave, tipo, limite]) => {
        const label = document.createElement('label');
        label.textContent = rotulo;
        const input = document.createElement('input');
        input.className = CAMPO;
        input.type = tipo;
        input.value = tarefa[chave];
        input.required = true;
        if (limite) input.maxLength = limite;
        label.append(input);
        form.append(label);
        return input;
      });
      const [descricao, responsavel, prazo, prioridade] = entradas;
      const rotuloObjetivo = document.createElement('label');
      rotuloObjetivo.textContent = 'Objetivo (opcional)';
      const objetivo = document.createElement('select');
      objetivo.className = CAMPO;
      preencherObjetivos(objetivo, tarefa.objetivoId);
      rotuloObjetivo.append(objetivo);
      const rotuloEstado = document.createElement('label');
      rotuloEstado.textContent = 'Alterar estado';
      const estado = document.createElement('select');
      estado.className = CAMPO;
      for (const [valor, rotulo] of Object.entries(rotulosEstado))
        estado.add(new Option(rotulo, valor));
      estado.value = tarefa.estado;
      rotuloEstado.append(estado);
      const rotuloAcao = document.createElement('label');
      rotuloAcao.textContent = 'Ação realizada ou justificativa';
      const campoAcao = document.createElement('textarea');
      campoAcao.className = AREA;
      campoAcao.value = tarefa.acaoOuJustificativa;
      rotuloAcao.append(campoAcao);
      const botao = document.createElement('button');
      botao.type = 'submit';
      botao.className = BOTAO;
      botao.textContent = 'Atualizar tarefa';
      const feedback = document.createElement('p');
      feedback.className = 'm-0 text-corpo empty:hidden';
      feedback.setAttribute('role', 'status');
      form.append(rotuloEstado, rotuloObjetivo, rotuloAcao, botao, feedback);
      form.addEventListener('input', () => formulariosAlterados.add(form));
      form.addEventListener('change', () => formulariosAlterados.add(form));
      form.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        const dados = {
          descricao: descricao?.value.trim() ?? '',
          responsavel: responsavel?.value.trim() ?? '',
          prazo: prazo?.value ?? '',
          prioridade: prioridade?.value.trim() ?? '',
          estado: estado.value,
          acaoOuJustificativa: campoAcao.value.trim(),
          objetivoId: objetivo.value || undefined,
        };
        const resultado = validarTarefaPlano({
          ...dados,
          acaoRealizada: dados.acaoOuJustificativa || undefined,
        });
        if (!dados.descricao || !resultado.valido) {
          feedback.textContent =
            'Preencha tarefa, responsável, prazo e prioridade. Informe a ação realizada ou justificativa para concluir.';
          return;
        }
        if (!selecionado) return;
        const pacienteId = selecionado;
        const atualizada = dados;
        const atualizadas = (tarefas.get(pacienteId) ?? []).map((item) =>
          item === tarefa ? atualizada : item,
        );
        const liberarTela = bloquearTelaTarefas();
        try {
          await salvarPrevia(pacienteId, 'tarefas', atualizadas);
          Object.assign(tarefa, atualizada);
          tarefas.set(
            pacienteId,
            atualizadas.map((item) => (item === atualizada ? tarefa : item)),
          );
          if (selecionado !== pacienteId || telaTarefas.hidden) return;
        } catch {
          feedback.textContent =
            'Não foi possível salvar. Confira a conexão ou reabra a prévia se houve alteração em outra aba.';
          return;
        } finally {
          liberarTela();
        }
        titulo.textContent = tarefa.descricao;
        detalhes.textContent = `Responsável: ${tarefa.responsavel} · Prazo: ${dataVisivel(tarefa.prazo)} · Prioridade: ${tarefa.prioridade} · Estado: ${rotulosEstado[tarefa.estado]}`;
        acao.textContent = tarefa.acaoOuJustificativa
          ? `Ação ou justificativa: ${tarefa.acaoOuJustificativa}`
          : '';
        mostrarObjetivo();
        formulariosAlterados.delete(form);
        feedback.textContent = 'Tarefa fictícia salva nesta demonstração local.';
      });
      item.append(titulo, detalhes, vinculo, acao, form);
      lista.append(item);
    }
  };
  const formulariosDeTarefas = () =>
    [...formulariosAlterados].filter((form) => telaTarefas.contains(form));
  const limparAlteracoesTarefas = () => {
    for (const form of formulariosDeTarefas()) formulariosAlterados.delete(form);
  };
  elemento('tasks-back').addEventListener('click', () => {
    void (async () => {
      if (formulariosDeTarefas().length && !(await confirmarDescarteDaPrevia())) return;
      limparAlteracoesTarefas();
      void carregarPendencias();
      telaTarefas.hidden = true;
      pacientes.hidden = false;
      elemento('patients-title').focus();
    })();
  });
  formularioTarefa.addEventListener('input', () => formulariosAlterados.add(formularioTarefa));
  formularioTarefa.addEventListener('change', () => formulariosAlterados.add(formularioTarefa));
  formularioTarefa.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!selecionado) return;
    const tarefa: Tarefa = {
      descricao: descricaoTarefa.value.trim(),
      responsavel: responsavelTarefa.value.trim(),
      prazo: prazoTarefa.value,
      prioridade: prioridadeTarefa.value.trim(),
      estado: estadoTarefa.value,
      acaoOuJustificativa: acaoTarefa.value.trim(),
      objetivoId: elemento<HTMLSelectElement>('task-goal').value || undefined,
    };
    const resultado = validarTarefaPlano({
      ...tarefa,
      acaoRealizada: tarefa.acaoOuJustificativa || undefined,
    });
    if (!tarefa.descricao || !resultado.valido) {
      elemento('task-feedback').textContent =
        'Preencha tarefa, responsável, prazo e prioridade. Para concluir, informe ação ou justificativa.';
      return;
    }
    if (
      formulariosDeTarefas().some((form) => form !== formularioTarefa) &&
      !(await confirmarDescarte('as alterações não guardadas em outras tarefas'))
    )
      return;
    const pacienteId = selecionado;
    const itens = [...(tarefas.get(pacienteId) ?? []), tarefa];
    const liberarTela = bloquearTelaTarefas();
    try {
      await salvarPrevia(pacienteId, 'tarefas', itens);
      tarefas.set(pacienteId, itens);
      if (selecionado !== pacienteId || telaTarefas.hidden) return;
    } catch {
      elemento('task-feedback').textContent =
        'Não foi possível salvar. Confira a conexão ou reabra a prévia se houve alteração em outra aba.';
      return;
    } finally {
      liberarTela();
    }
    limparAlteracoesTarefas();
    formularioTarefa.reset();
    atualizarTarefas();
    elemento('task-feedback').textContent = 'Tarefa fictícia salva nesta demonstração local.';
  });
  const camposRaiz = elemento('anamnese-fields');
  const primeiroCampo = camposRaiz.firstElementChild;
  if (!primeiroCampo) throw new Error('Campo de anamnese ausente');
  const modeloCampo = primeiroCampo.cloneNode(true) as HTMLFieldSetElement;
  const desenharCampos = (respostas: RespostaLocal[]) => {
    camposRaiz.replaceChildren();
    for (const [indice, resposta] of respostas.entries()) {
      const bloco = modeloCampo.cloneNode(true) as HTMLFieldSetElement;
      for (const controle of bloco.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >('input, textarea, select')) {
        const nome =
          controle.name ||
          (
            {
              'anamnese-state': 'estado',
              'anamnese-value': 'valor',
              'anamnese-source': 'fonte',
              'anamnese-date': 'data',
            } as Record<string, string>
          )[controle.id];
        if (!nome) throw new Error('Campo de anamnese inválido');
        controle.name = nome;
        controle.value = resposta[nome as keyof RespostaLocal];
        if (indice > 0 && controle.id) {
          const antigo = controle.id;
          controle.id = `${antigo}-${indice}`;
          bloco.querySelector(`label[for="${antigo}"]`)?.setAttribute('for', controle.id);
        }
      }
      const remover = document.createElement('button');
      remover.type = 'button';
      remover.className = BOTAO;
      remover.textContent = 'Remover campo';
      remover.setAttribute('aria-label', `Remover campo ${resposta.campo || indice + 1}`);
      remover.addEventListener('click', () => {
        bloco.remove();
        anamneseAlterada = true;
        atualizarProgresso();
        elemento('anamnese-feedback').textContent =
          'Campo removido do rascunho. Guarde para confirmar.';
        elemento('anamnese-add').focus();
      });
      bloco.append(remover);
      camposRaiz.append(bloco);
    }
  };
  const lerCampos = (): RespostaLocal[] =>
    Array.from(camposRaiz.querySelectorAll<HTMLFieldSetElement>('fieldset')).map((bloco) => {
      const obter = (nome: string) =>
        bloco.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          `[name="${nome}"]`,
        )?.value ?? '';
      return {
        secao: obter('secao'),
        campo: obter('campo'),
        estado: obter('estado'),
        valor: obter('valor'),
        fonte: obter('fonte'),
        data: obter('data'),
      };
    });
  const atualizarProgresso = () => {
    const respostas = lerCampos();
    const incompleta = respostas.some((item) => item.estado === 'pendente');
    elemento('anamnese-progress').textContent =
      respostas.length === 0
        ? 'Nenhum campo registrado nesta prévia.'
        : incompleta
          ? 'Anamnese incompleta: há informação pendente.'
          : 'Anamnese sem pendências nesta prévia.';
  };
  elemento('anamnese-add').addEventListener('click', () => {
    const respostas = lerCampos();
    if (respostas.length >= 100) {
      elemento('anamnese-feedback').textContent = 'Limite de 100 campos nesta prévia.';
      return;
    }
    respostas.push({ secao: '', campo: '', estado: 'pendente', valor: '', fonte: '', data: '' });
    desenharCampos(respostas);
    anamneseAlterada = true;
    elemento('anamnese-feedback').textContent = 'Há alterações não guardadas nesta prévia.';
    camposRaiz.lastElementChild?.querySelector<HTMLInputElement>('input')?.focus();
  });
  /** Sem rascunho não há o que perguntar, e a saída continua acontecendo no mesmo quadro:
   *  a confirmação só entra no caminho quando existe algo a perder. */
  const temRascunho = () => anamneseAlterada || formulariosAlterados.size > 0;
  const formularioAnamnese = elemento<HTMLFormElement>('anamnese-form');
  formularioAnamnese.addEventListener('input', () => {
    anamneseAlterada = true;
    elemento('anamnese-feedback').textContent = 'Há alterações não guardadas nesta prévia.';
  });
  elemento('back-patients').addEventListener('click', () => {
    void (async () => {
      if (temRascunho() && !(await confirmarDescarteDaPrevia())) return;
      anamneseAlterada = false;
      anamnese.hidden = true;
      pacientes.hidden = false;
      elemento('patients-title').focus();
    })();
  });
  formularioAnamnese.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!selecionado) return;
    const dados = lerCampos();
    if (
      dados.some(
        (item) =>
          !item.secao.trim() ||
          !item.campo.trim() ||
          !['pendente', 'informado', 'desconhecido', 'nao_se_aplica'].includes(item.estado) ||
          (item.estado !== 'pendente' && (!item.fonte.trim() || !item.data)) ||
          (item.estado === 'informado' && !item.valor.trim()),
      )
    ) {
      elemento('anamnese-feedback').textContent =
        'Confira seção, campo, estado, informação, fonte e data.';
      return;
    }
    const pacienteId = selecionado;
    bloquearFormulario(formularioAnamnese, true);
    try {
      await salvarPrevia(pacienteId, 'anamnese', dados);
      anamneses.set(pacienteId, dados);
      if (selecionado !== pacienteId || anamnese.hidden) return;
    } catch {
      elemento('anamnese-feedback').textContent =
        'Não foi possível salvar. Confira a conexão ou reabra a prévia se houve alteração em outra aba.';
      return;
    } finally {
      bloquearFormulario(formularioAnamnese, false);
    }
    anamneseAlterada = false;
    atualizarProgresso();
    elemento('anamnese-feedback').textContent = 'Anamnese fictícia salva nesta demonstração local.';
  });
  filtroSituacao.addEventListener('change', atualizar);
  desenharPrevia(
    'patient-search',
    createElement(BuscaPacientesLocal, {
      aoBuscar: (texto) => {
        buscaPaciente = texto;
        atualizar();
      },
    }),
  );
  const abrirSessao = async () => {
    login.hidden = true;
    pacientes.hidden = false;
    acoes.hidden = false;
    elemento('session-role').textContent = 'Demonstração local';
    elemento('scope-description').textContent =
      'Cadastros fictícios disponíveis nesta demonstração.';
    elemento('new-patient-link').hidden = false;
    elemento('cadastro').hidden = false;
    await carregar();
    if (!login.hidden) return;
    if (telaInterrompida && telaInterrompida !== pacientes) {
      pacientes.hidden = true;
      telaInterrompida.hidden = false;
      telaInterrompida = undefined;
    } else {
      telaInterrompida = undefined;
      elemento('patients-title').focus();
    }
  };
  const loginForm = elemento<HTMLFormElement>('demo-login-form');
  const senha = elemento<HTMLInputElement>('demo-password');
  loginForm.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const botao = elemento<HTMLButtonElement>('demo-login');
    botao.disabled = true;
    elemento('login-feedback').textContent = 'Entrando…';
    try {
      const resposta = await requisitar('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: senha.value }),
      });
      csrfToken = ((await resposta.json()) as { csrfToken: string }).csrfToken;
      senha.value = '';
      elemento('login-feedback').textContent = '';
      await abrirSessao();
    } catch {
      elemento('login-feedback').textContent =
        'Não foi possível entrar. Confira a senha e a conexão local. Rascunhos temporários permanecem nesta página até recarregá-la.';
    } finally {
      botao.disabled = false;
    }
  });
  elemento('logout').addEventListener('click', async () => {
    if (salvandoCadastro) return;
    if (temRascunho() && !(await confirmarDescarteDaPrevia())) return;
    geracaoPendencias++;
    try {
      await requisitar('/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: '{}',
      });
      window.location.reload();
    } catch {
      elemento('workspace-feedback').textContent =
        'Não foi possível sair. Confira a conexão e tente novamente.';
    }
  });
  elemento('reload-patients').addEventListener('click', () => {
    if (!salvandoCadastro) void carregar();
  });
  const cancelarEdicao = () => {
    editando = undefined;
    formulario.reset();
    elemento('patient-situation-history').replaceChildren();
    elemento('patient-situation-empty').hidden = false;
    formulariosAlterados.delete(formulario);
    elemento('create-title').textContent = 'Novo paciente';
    elemento('create-submit').textContent = 'Cadastrar paciente';
    elemento('cancel-edit').hidden = true;
  };
  formulario.addEventListener('input', () => formulariosAlterados.add(formulario));
  elemento('cancel-edit').addEventListener('click', () => {
    void (async () => {
      if (salvandoCadastro) return;
      if (formulariosAlterados.has(formulario) && !(await confirmarDescarteDaPrevia())) return;
      if (salvandoCadastro) return;
      cancelarEdicao();
      elemento('create-feedback').textContent = '';
    })();
  });
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (salvandoCadastro) return;
    const nomeLimpo = nome.value.trim();
    if (!nomeLimpo) {
      elemento('create-feedback').textContent = 'Informe o nome fictício.';
      nome.focus();
      return;
    }
    const cadastroOriginal = editando;
    const situacao = elemento<HTMLSelectElement>('patient-situation').value;
    const motivoSituacao = elemento<HTMLTextAreaElement>('patient-situation-reason').value.trim();
    if (!situacao && cadastroOriginal?.situacao) {
      elemento('create-feedback').textContent = 'Selecione a situação do acompanhamento.';
      elemento('patient-situation').focus();
      return;
    }
    if (situacao !== (cadastroOriginal?.situacao ?? '') && !motivoSituacao) {
      elemento('create-feedback').textContent = 'Informe o motivo da situação.';
      elemento('patient-situation-reason').focus();
      return;
    }
    salvandoCadastro = true;
    geracaoCadastros++;
    bloquearFormulario(formulario, true);
    elemento<HTMLButtonElement>('reload-patients').disabled = true;
    for (const botao of corpo.querySelectorAll<HTMLButtonElement>('[data-acao="editar-cadastro"]'))
      botao.disabled = true;
    elemento('create-feedback').textContent = 'Salvando cadastro…';
    try {
      const resposta = await requisitar(
        cadastroOriginal ? `/patients/${cadastroOriginal.id}` : '/patients',
        {
          method: cadastroOriginal ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
          body: JSON.stringify({
            name: nomeLimpo,
            preferredName: preferencia.value.trim(),
            birthDate: nascimento.value,
            phone: telefone.value.trim(),
            email: email.value.trim(),
            ...(situacao ? { situacao, motivoSituacao } : {}),
            ...(cadastroOriginal ? { revision: cadastroOriginal.revision ?? 0 } : {}),
          }),
        },
      );
      const { patient } = (await resposta.json()) as { patient: Paciente };
      if (cadastroOriginal)
        registros = registros.map((item) => (item.id === patient.id ? patient : item));
      else registros.push(patient);
      cancelarEdicao();
      atualizar();
      elemento('create-feedback').textContent = 'Cadastro fictício salvo nesta demonstração local.';
    } catch (erro) {
      elemento('create-feedback').textContent =
        erro instanceof Error && erro.message === '409'
          ? 'Cadastro alterado em outra aba. Copie seu rascunho, atualize a lista e reabra a edição.'
          : 'Não foi possível confirmar o salvamento. Preserve o rascunho e atualize a lista para conferir.';
    } finally {
      salvandoCadastro = false;
      bloquearFormulario(formulario, false);
      elemento<HTMLButtonElement>('reload-patients').disabled = false;
      for (const botao of corpo.querySelectorAll<HTMLButtonElement>(
        '[data-acao="editar-cadastro"]',
      ))
        botao.disabled = false;
    }
  });
  requisitar('/session')
    .then(async (resposta) => {
      const sessao = (await resposta.json()) as { authenticated: boolean; csrfToken?: string };
      if (sessao.authenticated && sessao.csrfToken) {
        csrfToken = sessao.csrfToken;
        await abrirSessao();
      }
    })
    .catch(() => {
      elemento('login-feedback').textContent =
        'Servidor local indisponível. Inicie a demonstração e recarregue a página.';
    });
  document.body.hidden = false;
}
