import { LoaderCircle } from 'lucide-react';
import {
  type Ref,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type { ClienteFFCM } from './api.ts';
import { FalhaApi, exigeNovoAcesso, mensagemFalha } from './api.ts';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';

import { Formulario } from './telas/formulario.js';

type Sessao = Awaited<ReturnType<ClienteFFCM['entrarInterno']>>;
type Opcoes = { podeIniciar(): boolean; ocupacao(valor: boolean): void };

export type ComandoLoginInterno = { limpar(): void };

/** O servidor só solicita a troca depois de validar a senha temporária. */
export function TelaLoginInterno({
  api,
  aoEntrar,
  opcoes,
  comando,
}: {
  api: ClienteFFCM;
  aoEntrar: (sessao: Sessao) => Promise<void>;
  opcoes?: Opcoes;
  comando: Ref<ComandoLoginInterno>;
}) {
  const [ocupada, definirOcupadaEstado] = useState(false);
  const [feedback, definirFeedback] = useState('');
  const [troca, definirTroca] = useState(false);
  const temporaria = useRef('');
  const nova = useRef<HTMLInputElement>(null);
  const repetir = useRef<HTMLInputElement>(null);

  const apiRef = useRef(api);
  apiRef.current = api;
  const aoEntrarRef = useRef(aoEntrar);
  aoEntrarRef.current = aoEntrar;
  const opcoesRef = useRef(opcoes);
  opcoesRef.current = opcoes;

  const geracaoRef = useRef(0);
  const ocupadaRef = useRef(false);

  const verificando = feedback === 'Verificando credenciais e autorização…';
  const emailRef = useRef<HTMLInputElement>(null);
  const senhaRef = useRef<HTMLInputElement>(null);
  const bloquear = useCallback((valor: boolean) => {
    opcoesRef.current?.ocupacao(valor);
    definirOcupadaEstado(valor);
  }, []);

  const aoEnviarLogin = useCallback(
    (_formulario: HTMLFormElement) => {
      if (ocupadaRef.current || opcoesRef.current?.podeIniciar() === false) return;
      const emailEl = emailRef.current;
      const senhaEl = senhaRef.current;
      if (!emailEl || !senhaEl) return;
      const alvo = emailEl.value.trim();
      let segredo = troca ? temporaria.current : senhaEl.value;
      let escolhida = nova.current?.value ?? '';
      if (
        troca &&
        (escolhida.length < 12 ||
          escolhida.length > 128 ||
          escolhida === segredo ||
          escolhida !== repetir.current?.value)
      ) {
        definirFeedback(
          escolhida !== repetir.current?.value
            ? 'As duas senhas precisam ser iguais.'
            : 'Escolha uma senha diferente da temporária, com 12 a 128 caracteres.',
        );
        nova.current?.focus();
        return;
      }
      senhaEl.value = '';
      if (nova.current) nova.current.value = '';
      if (repetir.current) repetir.current.value = '';
      const versao = geracaoRef.current;
      ocupadaRef.current = true;
      bloquear(true);
      definirFeedback('Verificando credenciais e autorização…');
      void (async () => {
        try {
          const sessao = troca
            ? await apiRef.current.entrarInterno(alvo, segredo, undefined, undefined, escolhida)
            : await apiRef.current.entrarInterno(alvo, segredo);
          segredo = '';
          if (versao !== geracaoRef.current) return;
          temporaria.current = '';
          flushSync(() => {
            definirTroca(false);
            definirFeedback('');
          });
          await aoEntrarRef.current(sessao);
        } catch (erro) {
          if (versao !== geracaoRef.current) return;
          if (!troca && erro instanceof FalhaApi && erro.status === 409) {
            temporaria.current = segredo;
            flushSync(() => {
              definirTroca(true);
              definirFeedback('');
            });
          } else {
            temporaria.current = '';
            flushSync(() => {
              definirTroca(false);
              definirFeedback(
                troca
                  ? 'Não foi possível concluir a entrada. Tente entrar com a nova senha. Se a troca foi recusada, use a temporária e escolha outra senha.'
                  : exigeNovoAcesso(erro)
                    ? 'Confira o e-mail, a senha e a liberação da conta pela Administração.'
                    : mensagemFalha(erro),
              );
            });
          }
        } finally {
          segredo = '';
          escolhida = '';
          if (versao === geracaoRef.current) {
            ocupadaRef.current = false;
            flushSync(() => bloquear(false));
            nova.current?.focus();
          }
        }
      })();
    },
    [bloquear, troca],
  );

  const limpar = useCallback(() => {
    geracaoRef.current += 1;
    ocupadaRef.current = false;
    temporaria.current = '';
    emailRef.current?.form?.reset();

    flushSync(() => {
      definirFeedback('');
      definirTroca(false);
      bloquear(false);
    });
  }, [bloquear]);

  useImperativeHandle(comando, () => ({ limpar }), [limpar]);
  useLayoutEffect(
    () => () => {
      geracaoRef.current += 1;
      if (ocupadaRef.current) opcoesRef.current?.ocupacao(false);
      temporaria.current = '';
    },
    [],
  );

  return (
    <>
      <p>
        {troca
          ? 'Primeiro acesso · Crie sua senha pessoal. Use de 12 a 128 caracteres e uma senha diferente da temporária.'
          : 'Use a senha recebida da Administração no primeiro acesso. Você vai criar sua própria senha antes de entrar.'}
      </p>
      <Formulario
        id="interno-login-form"
        method="post"
        autoComplete="on"
        aria-describedby="interno-feedback"
        aoEnviar={aoEnviarLogin}
      >
        <fieldset id="interno-login-fields" disabled={ocupada}>
          <legend className="sr-only">Credenciais da conta interna</legend>
          <Campo
            ref={emailRef}
            id="interno-email"
            rotulo="E-mail"
            readOnly={troca}
            name="email"
            tipo="email"
            autoComplete="username"
            required
            maxLength={254}
            autoCapitalize="none"
            spellCheck={false}
          />
          <div hidden={troca}>
            <Campo
              ref={senhaRef}
              id="interno-senha"
              rotulo="Senha"
              name="senha"
              tipo="password"
              autoComplete="current-password"
              required={!troca}
              maxLength={1024}
            />
          </div>
          {troca ? (
            <>
              <Campo
                ref={nova}
                id="interno-nova"
                rotulo="Nova senha"
                tipo="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
              <Campo
                ref={repetir}
                id="interno-repetir"
                rotulo="Confirme a nova senha"
                tipo="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </>
          ) : null}
          <Botao largo peso="principal" tipo="submit" aria-busy={verificando}>
            {verificando ? (
              <LoaderCircle size={18} aria-hidden="true" className="motion-safe:animate-spin" />
            ) : null}
            {troca ? 'Trocar senha e entrar' : 'Entrar com e-mail e senha'}
          </Botao>
          {troca ? (
            <Botao peso="discreto" aoAtivar={limpar}>
              Voltar à entrada
            </Botao>
          ) : null}
        </fieldset>
      </Formulario>

      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho que as provas já usam. */}
      <p
        role="status"
        id="interno-feedback"
        className={
          verificando
            ? 'sr-only'
            : 'text-(length:--texto-2) wrap-anywhere not-empty:my-4 data-[tone=error]:text-(--error) data-[tone=success]:text-(--primary)'
        }
        aria-live="polite"
        aria-atomic="true"
      >
        {feedback}
      </p>
    </>
  );
}
