/** @jsxRuntime automatic */
import { createRoot } from 'react-dom/client';
import { Aba, Abas, FaixaAbas, PainelAba } from '../../web/componentes/ui/abas.js';
import { AreaTexto } from '../../web/componentes/ui/area-texto.js';
import { Botao } from '../../web/componentes/ui/botao.js';
import { CaixaMarcar } from '../../web/componentes/ui/caixa-marcar.js';
import { Campo } from '../../web/componentes/ui/campo.js';
import { CampoData } from '../../web/componentes/ui/campo-data.js';
import { Interruptor } from '../../web/componentes/ui/interruptor.js';
import { MarcaEstado } from '../../web/componentes/ui/marca-estado.js';
import { SelecaoSimples } from '../../web/componentes/ui/selecao-simples.js';
import { Superficie } from '../../web/componentes/ui/superficie.js';

const raiz = document.getElementById('conteudo');
if (!raiz) throw new Error('A bancada precisa de um elemento de conteúdo.');

createRoot(raiz).render(
  <>
    <h1>Preferências do atendimento</h1>
    <Superficie>
      <Abas defaultValue="registro">
        <FaixaAbas aria-label="Preferências">
          <Aba value="registro" estado="2">
            Registro
          </Aba>
          <Aba value="acesso">Acesso</Aba>
        </FaixaAbas>
        <PainelAba value="registro">
          <Campo
            id="titulo"
            rotulo="Nome do campo"
            marcaRotulo="opcional"
            placeholder="ex.: Sessões no mês"
          />
          <SelecaoSimples id="tipo" rotulo="Tipo">
            <option>Texto</option>
          </SelecaoSimples>
          <CampoData id="data" rotulo="Data de início" />
          <AreaTexto id="turnos" rotulo="Turnos do dia" placeholder="Uma opção por linha" />
          <div className="flex flex-wrap items-center gap-2">
            <Botao peso="principal">Adicionar pessoa</Botao>
            <Botao>Atualizar</Botao>
            <Botao peso="discreto">Descartar</Botao>
            <Botao tamanho="linha">Editar</Botao>
            <Botao peso="perigo">Encerrar acesso</Botao>
          </div>
        </PainelAba>
        <PainelAba value="acesso">Visibilidade da equipe</PainelAba>
      </Abas>
      <div className="mt-4 grid gap-2">
        <CaixaMarcar rotulo="Fotos nos registros" />
        <CaixaMarcar rotulo="Campo ativo" defaultChecked disabled />
        <CaixaMarcar tipo="radio" name="local" rotulo="Em casa" defaultChecked />
        <CaixaMarcar tipo="radio" name="local" rotulo="Em instituição" />
        <Interruptor rotulo="Ver o financeiro" />
        <Interruptor rotulo="Aprovar plano de crise" disabled defaultChecked />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <MarcaEstado>Ativa</MarcaEstado>
        <MarcaEstado tom="aguardando">Aguardando</MarcaEstado>
        <MarcaEstado tom="atencao">Atenção</MarcaEstado>
        <MarcaEstado tom="contorno">Encerrada</MarcaEstado>
      </div>
    </Superficie>
  </>,
);
