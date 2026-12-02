(() => {
  const equipe = {
    marina: { nome: 'Dra. Marina F.', funcao: 'Case Manager' },
    ricardo: { nome: 'Dr. Ricardo L.', funcao: 'Psiquiatra' },
    camila: { nome: 'Dra. Camila R.', funcao: 'Psicóloga' },
  };

  const etapas = {
    Diagnóstico: 'etapa',
    Planejamento: 'planejar',
    Implementação: 'gear',
    Coordenação: 'users',
    Monitoramento: 'trend',
  };

  const casos = [
    {
      nome: 'Família Albuquerque',
      descricao: 'Caso familiar • Alta complexidade',
      responsavel: 'marina',
      etapa: 'Diagnóstico',
      acao: 'Reunião com equipe médica',
      contato: 'Hoje, 09:20',
      status: 'Urgente',
      prioridade: 'Urgente',
      altaComplexidade: true,
      novoNaSemana: true,
    },
    {
      nome: 'Sr. Antônio Martins',
      descricao: 'Caso individual • Saúde mental',
      responsavel: 'ricardo',
      etapa: 'Planejamento',
      acao: 'Revisar plano terapêutico',
      contato: 'Ontem, 17:40',
      status: 'Em acompanhamento',
      prioridade: 'Atenção',
    },
    {
      nome: 'Família Costa',
      descricao: 'Caso familiar • Reabilitação',
      responsavel: 'camila',
      etapa: 'Implementação',
      acao: 'Contato com família',
      contato: 'Ontem, 11:15',
      status: 'Aguardando retorno',
      prioridade: 'Atenção',
      novoNaSemana: true,
    },
    {
      nome: 'Sra. Helena Prado',
      descricao: 'Caso individual • Adesão ao cuidado',
      responsavel: 'marina',
      etapa: 'Coordenação',
      acao: 'Atualizar evolução clínica',
      contato: '20 jan, 16:30',
      status: 'Estável',
      prioridade: 'Normal',
    },
    {
      nome: 'Família Monteiro',
      descricao: 'Caso familiar • Cuidado contínuo',
      responsavel: 'camila',
      etapa: 'Monitoramento',
      acao: 'Agendar visita domiciliar',
      contato: '20 jan, 10:05',
      status: 'Em acompanhamento',
      prioridade: 'Normal',
    },
    {
      nome: 'João Pedro S.',
      descricao: 'Caso individual • Transição de cuidado',
      responsavel: 'ricardo',
      etapa: 'Implementação',
      acao: 'Reunião de alinhamento',
      contato: '19 jan, 14:20',
      status: 'Aguardando retorno',
      prioridade: 'Normal',
    },
    {
      nome: 'Família Ribeiro',
      descricao: 'Caso familiar • Suporte familiar',
      responsavel: 'marina',
      etapa: 'Monitoramento',
      acao: 'Revisar indicadores de evolução',
      contato: '19 jan, 09:10',
      status: 'Concluído',
      prioridade: 'Normal',
    },
  ];

  const lista = document.querySelector('#lista');
  const busca = document.querySelector('#busca');
  const global = document.querySelector('#global');
  const responsavel = document.querySelector('#responsavel');
  const prioridade = document.querySelector('#prioridade');
  const etapa = document.querySelector('#etapa');
  const vazio = document.querySelector('#vazio');
  const abas = [...document.querySelectorAll('[data-filtro]')];
  const detalhe = document.querySelector('#detalhe');
  const titulo = document.querySelector('#titulo-detalhe');
  const descricao = document.querySelector('#texto-detalhe');
  const menu = document.querySelector('#menu');
  const lateral = document.querySelector('#lateral');
  const larguraMovel = window.matchMedia('(max-width: 800px)');
  const svgNamespace = 'http://www.w3.org/2000/svg';
  let filtro = 'Todos';
  let gatilhoDetalhe;

  const estaAtivo = (caso) => caso.status !== 'Concluído';
  const normalizar = (texto) =>
    texto
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();

  function elemento(tag, classe, conteudo) {
    const item = document.createElement(tag);
    if (classe) item.className = classe;
    if (conteudo !== undefined) item.textContent = conteudo;
    return item;
  }

  function pessoa(foto, nome, subtitulo, clicavel = false) {
    const grupo = elemento('span', 'pessoa');
    const imagem = elemento('img');
    imagem.src = `casos-media/${foto}.webp`;
    imagem.alt = '';
    const texto = elemento('span');
    const tituloPessoa = elemento('strong');
    if (clicavel) {
      const botao = elemento('button', 'nome-caso', nome);
      botao.type = 'button';
      botao.dataset.person = nome;
      tituloPessoa.append(botao);
    } else {
      tituloPessoa.textContent = nome;
    }
    texto.append(tituloPessoa, elemento('small', '', subtitulo));
    grupo.append(imagem, texto);
    return grupo;
  }

  function comIcone(nome, texto) {
    const celula = elemento('span', 'celula-icone');
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svgNamespace, 'use');
    use.setAttribute('href', `#ic-${nome}`);
    svg.append(use);
    celula.append(svg, elemento('span', '', texto));
    return celula;
  }

  function correspondeAoFiltro(caso) {
    switch (filtro) {
      case 'Todos':
        return true;
      case 'Ativos':
        return estaAtivo(caso);
      case 'Concluídos':
        return caso.status === 'Concluído';
      default:
        return caso.status === filtro;
    }
  }

  function renderizar() {
    const termos = normalizar(busca.value).split(/\s+/);
    const linhas = casos.flatMap((caso, indice) => {
      const profissional = equipe[caso.responsavel];
      const texto = normalizar(
        [
          caso.nome,
          caso.descricao,
          profissional.nome,
          profissional.funcao,
          caso.etapa,
          caso.acao,
          caso.contato,
          caso.status,
        ].join(' '),
      );

      if (
        !correspondeAoFiltro(caso) ||
        (responsavel.value && caso.responsavel !== responsavel.value) ||
        (prioridade.value && caso.prioridade !== prioridade.value) ||
        (etapa.value && caso.etapa !== etapa.value) ||
        !termos.every((termo) => texto.includes(termo))
      )
        return [];

      const linha = elemento('tr');
      const tipoBadge =
        {
          Urgente: 'urgente',
          'Aguardando retorno': 'espera',
        }[caso.status] ?? 'ok';
      const celulas = [
        pessoa(`p${indice + 1}`, caso.nome, caso.descricao, true),
        pessoa(caso.responsavel, profissional.nome, profissional.funcao),
        comIcone(etapas[caso.etapa], caso.etapa),
        comIcone('calendar', caso.acao),
        caso.contato,
        elemento('span', `badge ${tipoBadge}`, caso.status),
      ];
      for (const conteudo of celulas) {
        const celula = elemento('td');
        celula.append(conteudo);
        linha.append(celula);
      }
      return [linha];
    });

    lista.replaceChildren(...linhas);
    vazio.hidden = linhas.length !== 0;
  }

  function selecionarFiltro(valor) {
    filtro = valor;
    for (const aba of abas) {
      const selecionada = aba.dataset.filtro === valor;
      aba.setAttribute('aria-pressed', String(selecionada));
      aba.classList.toggle('ativo', selecionada);
    }
    renderizar();
  }

  function adicionarOpcao(select, valor, rotulo = valor) {
    select.add(new Option(rotulo, valor));
  }

  for (const [id, profissional] of Object.entries(equipe)) {
    adicionarOpcao(responsavel, id, profissional.nome);
  }
  for (const valor of new Set(casos.map((caso) => caso.prioridade))) {
    adicionarOpcao(prioridade, valor);
  }
  for (const valor of Object.keys(etapas)) {
    adicionarOpcao(etapa, valor);
  }

  for (const [id, verifica] of Object.entries({
    ativos: estaAtivo,
    complexos: (caso) => caso.altaComplexidade,
    novos: (caso) => caso.novoNaSemana,
    retorno: (caso) => caso.status === 'Aguardando retorno',
  })) {
    const contador = document.getElementById(id);
    if (contador) contador.textContent = casos.filter(verifica).length;
  }

  for (const campo of [busca, global]) {
    campo.addEventListener('input', () => {
      busca.value = global.value = campo.value;
      renderizar();
    });
    campo.form?.addEventListener('submit', (evento) => evento.preventDefault());
  }
  for (const select of [responsavel, prioridade, etapa]) {
    select.addEventListener('change', renderizar);
  }

  for (const aba of abas) {
    aba.addEventListener('click', () => selecionarFiltro(aba.dataset.filtro));
  }
  document.querySelector('#limpar').addEventListener('click', () => {
    busca.value = global.value = '';
    responsavel.selectedIndex = prioridade.selectedIndex = etapa.selectedIndex = 0;
    selecionarFiltro('Todos');
    busca.focus();
  });

  function abrirDetalhe(nome, texto, gatilho) {
    titulo.textContent = nome;
    descricao.textContent = texto;
    if (!detalhe.open) {
      gatilhoDetalhe = gatilho;
      detalhe.showModal();
    }
  }

  const nomeSemTratamento = (nome) => normalizar(nome).replace(/^sr(?:a)?\.\s+/, '');

  document.addEventListener('click', (evento) => {
    const gatilho = evento.target.closest('[data-person], [data-detail][data-description]');
    if (!gatilho) return;

    if (gatilho.dataset.person) {
      const nome = nomeSemTratamento(gatilho.dataset.person);
      const caso = casos.find((item) => nomeSemTratamento(item.nome) === nome);
      if (!caso) return;
      evento.preventDefault();
      abrirDetalhe(
        caso.nome,
        `${caso.descricao}. ${equipe[caso.responsavel].nome} · ${caso.etapa} · ${caso.status}. Próxima ação: ${caso.acao}. Último contato: ${caso.contato}.`,
        gatilho,
      );
      return;
    }

    evento.preventDefault();
    abrirDetalhe(gatilho.dataset.detail, gatilho.dataset.description, gatilho);
  });

  document.querySelector('#fechar-detalhe').addEventListener('click', () => detalhe.close());
  detalhe.addEventListener('close', () => gatilhoDetalhe?.focus());

  function definirMenu(aberto) {
    lateral.dataset.open = String(aberto);
    menu.setAttribute('aria-expanded', String(aberto));
  }

  menu.addEventListener('click', () => {
    if (larguraMovel.matches) definirMenu(lateral.dataset.open !== 'true');
  });
  lateral.addEventListener('click', (evento) => {
    if (larguraMovel.matches && evento.target.closest('a, button')) definirMenu(false);
  });
  larguraMovel.addEventListener('change', () => definirMenu(false));
  document.addEventListener('keydown', (evento) => {
    if (detalhe.open) return;
    if (evento.key === 'Escape' && lateral.dataset.open === 'true') {
      definirMenu(false);
      menu.focus();
    }
    if ((evento.metaKey || evento.ctrlKey) && evento.key.toLowerCase() === 'k') {
      evento.preventDefault();
      const campo = global.getClientRects().length ? global : busca;
      campo.focus();
    }
  });

  selecionarFiltro('Todos');
})();
