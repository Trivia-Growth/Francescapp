import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  limiteDataAcontecimentoDiario,
  type RegistroDiario,
  type SalvarRegistroDiario,
} from '../packages/contracts/src/diario.js';
import { areaContatoCoordenacao } from '../packages/contracts/src/contato-coordenacao.js';
import { exigeNovoAcesso, mensagemFalha, semPermissao } from './api.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import {
  montarEvolucaoObjetivo,
  ultimasEvolucoes,
  type ObservacaoObjetivo,
} from './evolucao-objetivo.js';
import { campoInformado, indicadorDoPlano } from './panorama-plano.js';
import type { ObjetivoAtual } from './plano-cuidado.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
import type { ServicoDiario } from './servico-diario-http.js';
import { Formulario, valorDe } from './telas/formulario.js';

export type FonteEvolucaoObjetivos = {
  servico: ServicoDiario;
  obterAreas(): Promise<readonly string[]>;
};

type Alvo = Pick<ObjetivoAtual, 'objetivo' | 'objetivo_id'>;
type Opcoes = {
  pacienteId: string;
  fonte?: FonteEvolucaoObjetivos;
  aoPerderAcesso: (erro: unknown) => void;
};

// Uma única consulta autorizada para todos os objetivos. O estado local guarda
// apenas o recorte necessário para a Visão e é descartado ao sair do caso.
export function EvolucoesObjetivos({
  pacienteId,
  fonte,
  aoPerderAcesso,
  children,
}: Opcoes & {
  children: (
    abrir: ((item: Alvo) => void) | undefined,
    leituras: ReadonlyMap<string, ObservacaoObjetivo>,
  ) => ReactNode;
}) {
  const [ultimas, definirUltimas] = useState<ReturnType<typeof ultimasEvolucoes>>(new Map());
  const [alvo, definirAlvo] = useState<Alvo>();
  const [estado, definirEstado] = useState<'lendo' | 'pronto' | 'erro' | 'negado'>('lendo');
  const [aviso, definirAviso] = useState('');
  const servico = fonte?.servico;
  useEffect(() => {
    if (!servico || estado !== 'lendo') return;
    const controle = new AbortController();

    servico.consultar(pacienteId, controle.signal).then(
      (registros) => {
        if (controle.signal.aborted) return;
        definirUltimas(ultimasEvolucoes(registros));
        definirEstado('pronto');
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        if (semPermissao(erro)) definirEstado('negado');
        else if (exigeNovoAcesso(erro)) aoPerderAcesso(erro);
        else definirEstado('erro');
      },
    );
    return () => controle.abort();
  }, [servico, pacienteId, aoPerderAcesso, estado]);
  function concluir(registro: RegistroDiario) {
    const nova = ultimasEvolucoes([registro]).get(alvo?.objetivo_id ?? '');
    if (alvo && nova) {
      const anterior = ultimas.get(alvo.objetivo_id);
      if (!anterior || anterior.data <= nova.data)
        definirUltimas(new Map(ultimas).set(alvo.objetivo_id, nova));
    }
    definirAviso(
      alvo && nova && (ultimas.get(alvo.objetivo_id)?.data ?? '') > nova.data
        ? 'Evolução salva no Diário da equipe. A observação mais recente continua em Atual.'
        : 'Evolução salva no Diário da equipe.',
    );
    definirAlvo(undefined);
  }
  return (
    <>
      {fonte && estado === 'erro' ? (
        <div role="alert">
          Não foi possível consultar as evoluções do Diário.{' '}
          <Botao peso="discreto" aoAtivar={() => definirEstado('lendo')}>
            Consultar de novo
          </Botao>
        </div>
      ) : null}
      {fonte && estado === 'lendo' ? <output>Consultando as evoluções do Diário…</output> : null}
      {aviso ? <output>{aviso}</output> : null}
      {children(
        fonte && estado === 'pronto'
          ? (item) => {
              definirAviso('');
              definirAlvo(item);
            }
          : undefined,
        fonte && estado === 'pronto' ? ultimas : new Map(),
      )}
      {alvo && fonte ? (
        <EditorEvolucao
          alvo={alvo}
          fonte={fonte}
          pacienteId={pacienteId}
          aoPerderAcesso={aoPerderAcesso}
          aoSalvar={concluir}
          fechar={() => definirAlvo(undefined)}
        />
      ) : null}
    </>
  );
}

function EditorEvolucao({
  alvo,
  fonte,
  pacienteId,
  aoPerderAcesso,
  aoSalvar,
  fechar,
}: Required<Opcoes> & {
  alvo: Alvo;
  aoSalvar: (registro: RegistroDiario) => void;
  fechar: () => void;
}) {
  const base = useId();
  const [areas, definirAreas] = useState<readonly string[]>();
  const [erro, definirErro] = useState('');
  const [salvando, definirSalvando] = useState(false);
  const tentativa = useRef<{ entrada: SalvarRegistroDiario; chave: string } | null>(null);
  const ativo = useRef(true);
  const [hoje] = useState(() =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()),
  );
  const indicador = campoInformado(indicadorDoPlano(alvo.objetivo.observacaoProgresso).indicador);
  useEffect(() => {
    ativo.current = true;
    let cancelado = false;
    fonte.obterAreas().then(
      (nomes) => {
        if (!cancelado) definirAreas(nomes.filter((nome) => nome !== areaContatoCoordenacao));
      },
      () => {
        if (!cancelado) definirAreas([]);
      },
    );
    return () => {
      cancelado = true;
      ativo.current = false;
    };
  }, [fonte]);
  async function gravar(formulario: HTMLFormElement) {
    if (salvando) return;
    const campo = (nome: string) => valorDe(formulario, nome).trim();
    const dados = {
      valor: campo('valor'),
      medida: campo('medida'),
      detalhes: campo('detalhes'),
      area: campo('area'),
      data: campo('data'),
    };
    if (!dados.data || dados.data > limiteDataAcontecimentoDiario()) {
      definirErro('Confira a data da observação. Use uma data válida até hoje.');
      return;
    }
    if (
      !dados.area ||
      !dados.valor ||
      !dados.medida ||
      !dados.detalhes ||
      dados.area === areaContatoCoordenacao
    ) {
      definirErro('Preencha a área de atendimento, o valor observado, a medida e os detalhes.');
      return;
    }
    definirSalvando(true);
    definirErro('');
    try {
      const entrada = montarEvolucaoObjetivo(alvo.objetivo_id, alvo.objetivo.descricao, dados);
      if (
        !tentativa.current ||
        JSON.stringify(tentativa.current.entrada) !== JSON.stringify(entrada)
      )
        tentativa.current = { entrada, chave: crypto.randomUUID() };
      const registro = await fonte.servico.salvar(pacienteId, entrada, tentativa.current.chave);
      if (ativo.current) aoSalvar(registro);
    } catch (erro) {
      if (!ativo.current) return;
      if (semPermissao(erro))
        definirErro(
          'Seu acesso não permite publicar esta evolução. Confira o vínculo com a equipe do caso.',
        );
      else if (exigeNovoAcesso(erro)) aoPerderAcesso(erro);
      else definirErro(mensagemFalha(erro));
    } finally {
      if (ativo.current) definirSalvando(false);
    }
  }
  return (
    <Dialogo
      aberto
      titulo="Registrar evolução"
      descricao={rotuloExibicao(alvo.objetivo.descricao)}
      aoFechar={() => {
        if (!salvando) fechar();
      }}
    >
      <Formulario className="grid min-w-0 gap-sistema-4" aoEnviar={(form) => void gravar(form)}>
        <p className="m-0 text-corpo">
          Esta evolução fica no Diário, visível só para a equipe. A meta e a versão aprovada do
          plano permanecem como estão.
        </p>
        {indicador ? (
          <p className="m-0 wrap-anywhere text-corpo">Indicador do plano: {indicador}</p>
        ) : null}
        <fieldset className="m-0 grid min-w-0 gap-sistema-3 border-0 p-0" disabled={salvando}>
          <legend className="sr-only">Dados da observação</legend>
          <CampoData
            id={`${base}-data`}
            name="data"
            rotulo="Data da observação"
            defaultValue={hoje}
            required
          />
          {areas === undefined ? (
            <output>Consultando áreas…</output>
          ) : areas.length ? (
            <SelecaoAprimorada
              id={`${base}-area`}
              name="area"
              rotulo="Área do atendimento"
              required
              defaultValue=""
            >
              <option value="" disabled>
                Escolha a área
              </option>
              {areas.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </SelecaoAprimorada>
          ) : (
            <Campo
              id={`${base}-area`}
              name="area"
              rotulo="Área do atendimento"
              maxLength={120}
              required
            />
          )}
          <Campo
            id={`${base}-valor`}
            name="valor"
            rotulo="Valor observado"
            dica="Registre o que observou, por exemplo 8, sim ou não."
            maxLength={500}
            required
          />
          <Campo
            id={`${base}-medida`}
            name="medida"
            rotulo="Medida ou unidade"
            dica="Use a medida do plano, como minutos, repetições ou sim/não."
            maxLength={500}
            required
          />
          <AreaTexto
            id={`${base}-detalhes`}
            name="detalhes"
            rotulo="Detalhes da evolução"
            placeholder="Descreva a atividade, o apoio necessário e as mudanças observadas."
            maxLength={2000}
            required
          />
        </fieldset>
        {erro ? (
          <p role="alert" className="m-0 text-corpo">
            {erro}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-sistema-2">
          <Botao disabled={salvando} aoAtivar={fechar}>
            Cancelar
          </Botao>
          <Botao tipo="submit" peso="principal" disabled={salvando || !areas}>
            {salvando ? 'Salvando…' : 'Salvar evolução'}
          </Botao>
        </div>
      </Formulario>
    </Dialogo>
  );
}
