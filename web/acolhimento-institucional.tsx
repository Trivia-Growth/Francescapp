import { ClipboardCheck, Layers, Settings, Stethoscope, TrendingUp, Users } from 'lucide-react';
import {
  chaveEtapa,
  chaveFaixaTexto,
  chaveFaixaTitulo,
  dadosMembroAcolhimento,
  etapasAcolhimento,
} from '../packages/contracts/src/acolhimento.ts';
import type { ItemComoFunciona } from '../packages/contracts/src/regras-atendimento.ts';
import { FotoPublicada } from './foto-publicada.tsx';
import './estilos/acolhimento-institucional.css';

const iconesEtapas = [Stethoscope, ClipboardCheck, Settings, Users, TrendingUp] as const;

export function AcolhimentoInstitucional({
  itens,
  podeEditar,
}: {
  itens: readonly ItemComoFunciona[];
  podeEditar: boolean;
}) {
  const textos = new Map(
    itens.flatMap(({ chave, valor }) =>
      typeof valor === 'string' ? [[chave, valor.trim()] as const] : [],
    ),
  );
  const titulo = textos.get(chaveFaixaTitulo);
  const texto = textos.get(chaveFaixaTexto);
  const etapas = etapasAcolhimento.flatMap((etapa) => {
    const titulo = textos.get(chaveEtapa(etapa, 'titulo'));
    return titulo
      ? [
          {
            etapa,
            titulo,
            texto: textos.get(chaveEtapa(etapa, 'texto')),
            Icone: iconesEtapas[etapa - 1] ?? Layers,
          },
        ]
      : [];
  });
  const equipe = itens
    .flatMap(({ chave, valor, versao }) =>
      typeof valor === 'string' ? [] : [{ chave, versao, ...dadosMembroAcolhimento(valor) }],
    )
    .sort((a, b) => a.ordem - b.ordem || a.chave.localeCompare(b.chave));
  const faltaConteudo =
    !titulo ||
    !texto ||
    etapas.length < etapasAcolhimento.length ||
    etapas.some((etapa) => !etapa.texto) ||
    equipe.length < 4;

  if (!titulo && !texto && !etapas.length && !equipe.length && !podeEditar) return null;

  return (
    <div className="acolhimento-institucional">
      {titulo || texto ? (
        <section className="acolhimento-faixa" aria-label="Apresentação institucional">
          <div className="acolhimento-faixa-texto">
            <p className="acolhimento-faixa-servico">Case Management</p>
            {titulo ? <h3>{titulo}</h3> : null}
            {texto ? <p>{texto}</p> : null}
          </div>
        </section>
      ) : null}
      {etapas.length || equipe.length ? (
        <div className="acolhimento-paineis">
          {etapas.length ? (
            <section className="acolhimento-painel" aria-labelledby="acolhimento-etapas">
              <h3 id="acolhimento-etapas">
                <Layers size={22} aria-hidden="true" /> Etapas do Case Management
              </h3>
              <ol className="acolhimento-etapas">
                {etapas.map(({ etapa, titulo, texto, Icone }) => (
                  <li key={etapa}>
                    <span className="acolhimento-icone-etapa">
                      <Icone size={27} strokeWidth={1.5} aria-hidden="true" />
                    </span>
                    <div>
                      <h4>{titulo}</h4>
                      {texto ? <p>{texto}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {equipe.length ? (
            <section className="acolhimento-painel" aria-labelledby="acolhimento-equipe">
              <h3 id="acolhimento-equipe">
                <Users size={22} aria-hidden="true" /> Equipe multidisciplinar
              </h3>
              <ul className="acolhimento-equipe">
                {equipe.map(({ chave, versao, nome, funcao, foto }) => (
                  <li key={chave}>
                    <div className="acolhimento-moldura-foto">
                      <FotoPublicada
                        key={versao}
                        base64={foto}
                        classe="acolhimento-retrato"
                        tamanho={72}
                        carregamento="lazy"
                      />
                    </div>
                    <h4>{nome}</h4>
                    <p>{funcao}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
      {podeEditar && faltaConteudo ? (
        <p className="acolhimento-aviso">
          <strong>Acolhimento a preencher.</strong> Edite os textos e a galeria em{' '}
          <a href="#administracao/configuracao">Administração → Configuração</a>.
        </p>
      ) : null}
    </div>
  );
}
