/* Meus Estudos · CFO 2026
 * Login e progresso na nuvem com o Supabase. Uma cópia fica no navegador para abrir rápido.
 * A avaliação dos resumos é feita pela rota /api/avaliar (servidor), que chama o Claude.
 * Visual baseado no protótipo feito no Lovable.
 */

(async function () {
  "use strict";
  const { createClient } = window.supabase; // biblioteca em public/vendor/ (servida pelo próprio site)

  const CHAVE_BASE = "meus-estudos-v2";
  const CHAVE_DICA = "meus-estudos-dica-vista";
  const NOTA_MINIMA = 7;
  const MIN_CARACTERES = 150;
  const MATERIAS = window.MATERIAS || [];
  const QUESTOES = window.QUESTOES || {};
  const ICONES = window.ICONES || {};

  // Ícone e cor de cada matéria (do protótipo).
  const VISUAL = {
    "historia": ["landmark", "terra"],
    "filosofia": ["lightbulb", "violet"],
    "sociologia": ["users-round", "blue"],
    "geografia": ["globe", "green"],
    "lingua-portuguesa": ["book-a", "rose"],
    "ingles-espanhol": ["languages", "cyan"],
    "matematica": ["calculator", "blue"],
    "fisica": ["atom", "violet"],
    "quimica": ["flask-conical", "green"],
    "biologia": ["leaf", "green"],
    "nocoes-de-administracao-publica": ["scale", "terra"],
    "informatica": ["monitor", "cyan"],
    "redacao": ["pen-line", "rose"],
  };

  // Ícones que você pode escolher para as matérias de "Outros estudos" (com a cor de cada um).
  const ICONES_LIVRES = [
    ["monitor", "cyan"], ["code", "violet"], ["languages", "blue"], ["calculator", "terra"],
    ["brain", "rose"], ["briefcase", "green"], ["palette", "violet"], ["music", "rose"],
    ["dumbbell", "terra"], ["globe", "green"], ["flask-conical", "cyan"], ["book-open", "blue"],
  ];
  const corDoIcone = (nome) => (ICONES_LIVRES.find(([n]) => n === nome) || [nome, "blue"])[1];

  // ---------- Utilidades de DOM ----------
  function el(tag, attrs, ...filhos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "checked") n.checked = !!v;
      else if (k === "value") n.value = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const f of filhos.flat()) {
      if (f == null || f === false) continue;
      n.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return n;
  }
  const SVG_NS = "http://www.w3.org/2000/svg";
  function icone(nome, tam = 16, classe = "", traco = 2) {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("width", tam); s.setAttribute("height", tam);
    s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", traco); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("class", ("icone " + classe).trim());
    s.innerHTML = ICONES[nome] || "";
    return s;
  }
  // Troca os <i data-icone> do index.html pelos desenhos.
  document.querySelectorAll("i[data-icone]").forEach((i) =>
    i.replaceWith(icone(i.dataset.icone, Number(i.dataset.tam) || 16, i.dataset.classe || "")));
  function marca() {
    return el("div", { class: "brand" },
      el("span", { class: "brand-mark" }, icone("book-open", 23, "", 1.8)),
      el("span", {}, "Meus Estudos", el("span", { class: "brand-edition" }, "CFO 2026")));
  }
  document.querySelectorAll("[data-marca]").forEach((a) => a.replaceChildren(marca()));
  function iconeMateria(m) {
    const [nome, tom] = m.icone ? [m.icone, corDoIcone(m.icone)] : VISUAL[m.id] || ["book-open", "blue"];
    return el("span", { class: `subject-icon tone-${tom}` }, icone(nome, 22, "", 1.7));
  }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const nota = (n) => Number(n).toLocaleString("pt-BR");

  // ---------- Supabase ----------
  let sb = null;
  let usuario = null;
  try {
    const r = await fetch("/api/config");
    const cfg = await r.json();
    if (!r.ok) throw new Error(cfg.erro || "config");
    sb = createClient(cfg.supabaseUrl, cfg.supabaseKey);
  } catch (err) {
    document.getElementById("carregando").replaceChildren(el("div", { class: "aviso" },
      "O site ainda não está configurado: ", err.message, " Veja o passo a passo no README do GitHub."));
    return;
  }

  // ---------- Estado ----------
  // topicos: progresso de cada tópico (CFO e outros estudos).
  // livres: matérias e tópicos criados por você em "Outros estudos".
  // questoes: alternativa que você marcou em cada questão de treino.
  const normalizarEstado = (d) => ({
    topicos: d && typeof d.topicos === "object" && d.topicos ? d.topicos : {},
    livres: d && Array.isArray(d.livres) ? d.livres : [],
    questoes: d && typeof d.questoes === "object" && d.questoes && !Array.isArray(d.questoes) ? d.questoes : {},
  });
  let estado = normalizarEstado({});
  const chaveLocal = () => `${CHAVE_BASE}:${usuario.id}`;
  function carregarLocal() {
    try {
      const dados = JSON.parse(localStorage.getItem(chaveLocal()));
      if (dados && typeof dados.topicos === "object") return normalizarEstado(dados);
    } catch (_) { /* cópia local corrompida: ignora */ }
    return null;
  }

  // Salva no aparelho na hora, e na nuvem 1 segundo depois da última mudança.
  let timerNuvem = null;
  function salvar() {
    localStorage.setItem(chaveLocal(), JSON.stringify(estado));
    clearTimeout(timerNuvem);
    mostrarSync("salvando");
    timerNuvem = setTimeout(enviarNuvem, 1000);
  }
  async function enviarNuvem() {
    timerNuvem = null;
    const { error } = await sb.from("progresso")
      .upsert({ user_id: usuario.id, dados: estado, atualizado_em: new Date().toISOString() });
    mostrarSync(error ? "erro" : "ok");
    if (error) console.error(error);
  }
  async function baixarNuvem() {
    const { data, error } = await sb.from("progresso").select("dados").eq("user_id", usuario.id).maybeSingle();
    if (error) { mostrarSync("erro"); console.error(error); return false; }
    if (data && data.dados && typeof data.dados.topicos === "object") {
      estado = normalizarEstado(data.dados);
      localStorage.setItem(chaveLocal(), JSON.stringify(estado));
      mostrarSync("ok");
      return true;
    }
    // Primeira vez na nuvem: leva junto o que já estava salvo neste navegador (versão antiga do site).
    const antigo = carregarLocal() || (() => {
      try { const v1 = JSON.parse(localStorage.getItem("meus-estudos-v1")); return v1 && v1.topicos ? { topicos: v1.topicos } : null; } catch (_) { return null; }
    })();
    if (antigo) { estado = normalizarEstado(antigo); salvar(); }
    return true;
  }
  function mostrarSync(tipo) {
    const n = document.getElementById("sync");
    if (!n) return;
    n.dataset.tipo = tipo;
    const textos = { salvando: ["loader-circle", "Salvando…"], ok: ["cloud", "Salvo na nuvem"], erro: ["cloud-off", "Salvo só neste aparelho"] };
    const t = textos[tipo];
    n.replaceChildren(...(t ? [icone(t[0], 14, tipo === "salvando" ? "girando" : ""), t[1]] : []));
  }

  function infoTopico(id) {
    if (!estado.topicos[id]) estado.topicos[id] = { estudado: false, concluido: false, resumo: "", avaliacoes: [] };
    return estado.topicos[id];
  }
  function statusDe(id) {
    const t = estado.topicos[id];
    if (t && t.concluido) return "concluido";
    if (t && t.estudado) return "estudado";
    return "nao";
  }
  function progresso(topicos) {
    let estudados = 0, concluidos = 0;
    for (const t of topicos) {
      const s = statusDe(t.id);
      if (s === "concluido") concluidos++;
      else if (s === "estudado") estudados++;
    }
    return { total: topicos.length, estudados, concluidos };
  }
  function ultimaAvaliacao(id) {
    const info = estado.topicos[id];
    return info && info.avaliacoes && info.avaliacoes.length ? info.avaliacoes[info.avaliacoes.length - 1] : null;
  }
  // Classes do visual: new (não estudado), studied (estudado), done (concluído).
  const CLASSE = { nao: "new", estudado: "studied", concluido: "done" };

  // ---------- Peças de tela ----------
  function anel(percentual) {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("viewBox", "0 0 80 80"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = `<circle class="ring-track" cx="40" cy="40" r="33"/><circle class="ring-value" cx="40" cy="40" r="33" stroke-dasharray="${percentual * 2.073} 207.3"/>`;
    return el("div", { class: "progress-ring" }, s, el("strong", {}, `${percentual}%`));
  }
  function visaoGeral(p, titulo, linhas, comLegendas) {
    const restantes = p.total - p.concluidos - p.estudados;
    const stat = (classe, rotulo, valor, legenda) => el("div", { class: "stat" },
      el("span", { class: "stat-label" }, el("i", { class: `status-dot ${classe}` }), rotulo),
      el("strong", {}, valor),
      comLegendas ? el("small", {}, legenda) : null);
    return el("section", { class: "overview", "aria-label": "Progresso" },
      el("div", { class: "overall" },
        anel(pct(p.concluidos, p.total)),
        el("div", {}, el("h2", {}, titulo), el("p", {}, linhas[0], el("br"), linhas[1]))),
      stat("done", "Concluídos", p.concluidos, "Resumo aprovado"),
      stat("studied", "Estudados", p.estudados, "Falta o resumo"),
      stat("", "Não estudados", restantes, "Novos aprendizados"));
  }

  // ---------- Telas ----------
  let filtro = "";
  const normalizar = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const gerarId = (prefixo) => `${prefixo}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const livres = () => estado.livres;
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  // Monta a grade de cartões com busca (usada no CFO e em Outros estudos).
  function gradeComBusca(materias, area, extra) {
    const grade = el("div", { class: "subject-grid" });
    const vazio = el("div", { class: "empty-state", hidden: true });
    const busca = el("input", {
      "aria-label": "Buscar matéria ou tópico", placeholder: "Buscar matéria ou tópico…", value: filtro,
      oninput: (e) => { filtro = e.target.value; desenhar(); },
    });
    function desenhar() {
      const f = normalizar(filtro.trim());
      const lista = materias.filter((m) => !f || normalizar(m.nome).includes(f) || m.topicos.some((t) => normalizar(t.titulo).includes(f)));
      grade.replaceChildren(...lista.map((m) => cartaoMateria(m, area)), ...(!f && extra ? [extra()] : []));
      vazio.hidden = lista.length > 0 || !f;
      vazio.textContent = `Nenhuma matéria encontrada para “${filtro}”.`;
    }
    desenhar();
    return { busca: el("div", { class: "search-field" }, icone("search", 16), busca), grade, vazio };
  }
  const legenda = () => el("div", { class: "legend" },
    el("span", {}, el("i", { class: "status-dot done" }), "Concluído"),
    el("span", {}, el("i", { class: "status-dot studied" }), "Estudado · falta o resumo"),
    el("span", {}, el("i", { class: "status-dot" }), "Não estudado"));

  function telaInicio() {
    const todos = MATERIAS.flatMap((m) => m.topicos);
    const p = progresso(todos);
    const g = gradeComBusca(MATERIAS, "cfo");
    return [
      el("section", { class: "page-intro" },
        el("div", {},
          el("div", { class: "eyebrow" }, "SEU PRÓXIMO CAPÍTULO COMEÇA AQUI"),
          el("h1", {}, "Vamos continuar os estudos?"),
          el("p", {}, "Seu objetivo está cada vez mais perto. Acompanhe sua evolução.")),
        el("div", { class: "year-badge" }, icone("graduation-cap", 18), "Preparação CFO 2026")),
      visaoGeral(p, "Progresso geral", ["do edital concluído", `${p.concluidos} de ${p.total} tópicos`], true),
      el("section", {},
        el("div", { class: "section-heading" },
          el("div", {},
            el("h2", {}, "Suas matérias ", el("span", {}, MATERIAS.length)),
            el("p", {}, "Escolha uma matéria e dê o próximo passo.")),
          g.busca),
        legenda(), g.grade, g.vazio),
    ];
  }

  function telaOutros() {
    const materias = livres();
    const p = progresso(materias.flatMap((m) => m.topicos));
    const intro = el("section", { class: "page-intro com-acao" },
      el("div", {},
        el("div", { class: "eyebrow" }, "SEUS ESTUDOS, DO SEU JEITO"),
        el("h1", {}, "Outros estudos"),
        el("p", {}, "Monte suas próprias matérias e tópicos, separados do edital do CFO.")),
      el("button", { type: "button", class: "btn btn-primario btn-toque", onclick: () => formMateria() }, icone("plus", 16), "Nova matéria"));
    if (!materias.length) {
      return [intro, el("section", { class: "free-empty" },
        el("span", { class: "subject-icon tone-blue" }, icone("folder-open", 26, "", 1.7)),
        el("h2", {}, "Comece criando uma matéria"),
        el("p", {}, "Por exemplo: Tecnologia, Inglês ou Programação. Depois você coloca os tópicos que quer estudar e acompanha tudo do mesmo jeito que no CFO: marca o que estudou, escreve o resumo e a IA dá a nota."),
        el("button", { type: "button", class: "btn btn-primario btn-toque", onclick: () => formMateria() }, icone("plus", 16), "Criar minha primeira matéria"))];
    }
    const g = gradeComBusca(materias, "outros", () => el("button", { type: "button", class: "subject-card new-subject-card", onclick: () => formMateria() },
      el("span", { class: "new-subject-plus" }, icone("plus", 22)), el("span", {}, "Nova matéria")));
    return [
      intro,
      visaoGeral(p, "Progresso geral", ["dos seus outros estudos", `${p.concluidos} de ${p.total} tópicos`], true),
      el("section", {},
        el("div", { class: "section-heading" },
          el("div", {},
            el("h2", {}, "Suas matérias ", el("span", {}, materias.length)),
            el("p", {}, "Escolha uma matéria e dê o próximo passo.")),
          g.busca),
        legenda(), g.grade, g.vazio),
    ];
  }

  function cartaoMateria(m, area) {
    const p = progresso(m.topicos);
    const href = area === "outros" ? `#/outros/${m.id}` : `#/materia/${m.id}`;
    return el("a", { class: "subject-card", href, "aria-label": `Abrir ${m.nome}` },
      el("div", { class: "card-top" },
        iconeMateria(m),
        el("span", { class: "questions-tag" }, icone("list-checks", 13),
          area === "outros" ? plural(m.topicos.length, "tópico", "tópicos") : plural(m.questoes, "questão", "questões"))),
      el("h3", {}, m.nome),
      el("div", { class: "card-progress-label" },
        el("span", {}, el("strong", {}, p.concluidos), ` / ${p.total} concluídos`),
        el("b", {}, `${pct(p.concluidos, p.total)}%`)),
      el("progress", { value: p.concluidos, max: p.total || 1, "aria-label": `Progresso em ${m.nome}` }),
      el("div", { class: "card-footer" },
        el("span", {}, ...(p.total === 0
          ? [icone("plus", 12), "Adicione os tópicos"]
          : p.estudados > 0
            ? [el("i", { class: "status-dot studied" }), `${p.estudados} aguardando resumo`]
            : p.concluidos === p.total
              ? [icone("circle-check", 12), "Matéria concluída!"]
              : p.concluidos > 0
                ? [icone("circle-check", 12), "Continue de onde parou"]
                : [icone("circle-check", 12), "Vamos começar?"])),
        icone("arrow-right", 15)));
  }

  // Filtro de tópicos e seções fechadas ficam guardados enquanto a página estiver aberta.
  const filtroTopicos = {};
  const secoesFechadas = new Set();

  // Abas "Tópicos do edital" e "Questões" (só nas matérias do CFO que têm questões).
  function abasMateria(m, aba) {
    const qs = QUESTOES[m.id];
    if (!qs || !qs.length) return null;
    const aba1 = (id, href, ic, rotulo, n) => el("a", {
      class: "subject-tab", href, "aria-current": aba === id ? "page" : null,
    }, icone(ic, 16), rotulo, el("span", { class: "filter-count" }, n));
    return el("nav", { class: "subject-tabs", "aria-label": `Seções de ${m.nome}` },
      aba1("topicos", `#/materia/${m.id}`, "list-checks", "Tópicos do edital", m.topicos.length),
      aba1("questoes", `#/materia/${m.id}/questoes`, "circle-check", "Questões", qs.length));
  }

  function telaMateria(m, area) {
    const livre = area === "outros";
    if (!m) {
      return [el("h1", {}, "Matéria não encontrada"),
        el("a", { class: "back-link", href: livre ? "#/outros" : "#/" }, "Voltar")];
    }
    const p = progresso(m.topicos);
    const percentual = pct(p.concluidos, p.total);
    const acoes = livre
      ? el("div", { class: "page-actions" },
        el("button", { type: "button", class: "btn btn-primario btn-toque", onclick: () => formTopicos(m) }, icone("plus", 16), "Novos tópicos"),
        el("button", { type: "button", class: "btn btn-contorno btn-toque", onclick: () => formMateria(m) }, icone("pencil", 16), "Editar matéria"))
      : el("div", { class: "year-badge" }, icone("list-checks", 17), `${percentual}% concluído`);
    return [el("div", { class: "subject-page" },
      el("a", { class: "back-link", href: livre ? "#/outros" : "#/" }, icone("arrow-left", 15), livre ? "Outros estudos" : "Todas as matérias"),
      el("section", { class: "page-intro" },
        el("div", { class: "subject-title" },
          iconeMateria(m),
          el("div", {},
            el("h1", {}, m.nome),
            el("p", {}, livre
              ? `${plural(m.topicos.length, "tópico", "tópicos")} · ${percentual}% concluído`
              : `${m.questoes} questões na prova · ${m.topicos.length} tópicos no edital`))),
        acoes),
      livre ? null : abasMateria(m, "topicos"),
      m.topicos.length
        ? [visaoGeral(p, "Seu progresso", [`${p.concluidos} de ${p.total} tópicos`, "concluídos nesta matéria"], false),
          el("header", { class: "subject-sticky-header", "aria-label": "Progresso da matéria" },
            el("div", { class: "sticky-subject-name" }, m.nome),
            el("span", { class: "sticky-subject-percent" }, `${percentual}%`),
            el("progress", { value: p.concluidos, max: p.total || 1, "aria-label": `Progresso em ${m.nome}` })),
          listaTopicos(m, livre)]
        : el("section", { class: "free-empty" },
          el("h2", {}, "Nenhum tópico ainda"),
          el("p", {}, "Coloque aqui o que você quer estudar nesta matéria. Pode colar vários de uma vez, um por linha."),
          el("button", { type: "button", class: "btn btn-primario btn-toque", onclick: () => formTopicos(m) }, icone("plus", 16), "Adicionar tópicos")))];
  }

  function listaTopicos(m, livre) {
    const caixa = el("div", {});
    const filtros = [["todos", "Todos"], ["nao", "Não estudados"], ["estudado", "Falta resumo"], ["concluido", "Concluídos"]];
    const contar = (v) => m.topicos.filter((t) => v === "todos" || statusDe(t.id) === v).length;
    const atualF = filtroTopicos[m.id] || "todos";

    if (!localStorage.getItem(CHAVE_DICA)) {
      const dica = el("aside", { class: "steps-hint", "aria-label": "Como concluir um tópico" },
        icone("lightbulb", 18, "steps-hint-icon"),
        el("div", {},
          el("p", {}, "Marque quando estudar. Para concluir, escreva um resumo e tire 7 ou mais."),
          el("ol", { class: "steps-flow" },
            el("li", {}, el("span", { class: "step-indicator new" }), "Não estudado"),
            el("li", {}, el("span", { class: "step-indicator studied" }), "Estudado (falta o resumo)"),
            el("li", {}, el("span", { class: "step-indicator done" }, icone("check", 10, "", 3)), "Concluído (nota 7+)"))),
        el("button", { type: "button", class: "btn btn-fantasma btn-toque-icone", "aria-label": "Entendi, fechar dica",
          onclick: () => { localStorage.setItem(CHAVE_DICA, "1"); dica.remove(); } }, icone("x", 16)));
      caixa.append(dica);
    }

    caixa.append(el("div", { class: "topic-filters", role: "group", "aria-label": "Filtrar tópicos" },
      filtros.map(([v, rotulo]) => el("button", {
        type: "button", class: "topic-filter", "aria-pressed": String(atualF === v),
        onclick: () => { filtroTopicos[m.id] = v; rotear(); },
      }, v !== "todos" ? el("i", { class: `status-dot ${CLASSE[v]}`, "aria-hidden": "true" }) : null,
      rotulo, el("span", { class: "filter-count" }, contar(v))))));

    if (contar(atualF) === 0) caixa.append(el("p", { class: "empty-state", role: "status" }, "Nenhum tópico neste filtro."));

    // Agrupa os tópicos pelas seções (na ordem em que aparecem).
    const secoes = [];
    for (const t of m.topicos) {
      const nome = t.secao || (livre ? "Tópicos" : "Conteúdo geral");
      let s = secoes.find((x) => x.nome === nome);
      if (!s || (!livre && s !== secoes[secoes.length - 1])) { s = { nome, topicos: [] }; secoes.push(s); }
      s.topicos.push(t);
    }
    secoes.forEach((s, i) => {
      const visiveis = s.topicos.filter((t) => atualF === "todos" || statusDe(t.id) === atualF);
      if (!visiveis.length) return;
      const chave = `${m.id}:${s.nome}:${i}`;
      const aberta = !secoesFechadas.has(chave);
      const conteudo = el("div", { class: "topic-list", id: `secao-${m.id}-${i}`, hidden: !aberta },
        visiveis.map((t) => linhaTopico(m, t, livre)));
      const botao = el("button", {
        type: "button", class: "section-toggle", "data-state": aberta ? "open" : "closed",
        "aria-expanded": String(aberta), "aria-controls": `secao-${m.id}-${i}`,
        onclick: () => {
          const abrir = conteudo.hidden;
          conteudo.hidden = !abrir;
          botao.dataset.state = abrir ? "open" : "closed";
          botao.setAttribute("aria-expanded", String(abrir));
          if (abrir) secoesFechadas.delete(chave); else secoesFechadas.add(chave);
        },
      }, el("span", { class: "section-name" }, s.nome),
      el("span", { class: "section-count" }, `${s.topicos.filter((t) => statusDe(t.id) === "concluido").length}/${s.topicos.length} concluídos`),
      icone("chevron-down", 17, "section-chevron"));
      caixa.append(el("div", { class: "topic-section" }, el("h2", {}, botao), conteudo));
    });
    return caixa;
  }

  function linhaTopico(m, t, livre) {
    const s = statusDe(t.id);
    const c = CLASSE[s];
    const ult = ultimaAvaliacao(t.id);
    const bolinha = el("span", { class: `step-indicator ${c}`, "aria-hidden": "true" }, s === "concluido" ? icone("check", 14, "", 3) : null);
    const marcador = s === "concluido"
      ? el("span", { class: "step-target completed", tabindex: "0", role: "img",
        title: "Concluído pelo resumo aprovado com nota 7 ou mais.",
        "aria-label": `${t.titulo}: concluído pelo resumo aprovado` }, bolinha)
      : el("button", {
        type: "button", role: "checkbox", class: "step-target", "aria-checked": String(s === "estudado"),
        "aria-label": `Marcar ${t.titulo} como estudado`,
        title: s === "estudado" ? "Desmarcar como estudado" : "Marcar como estudado",
        onclick: () => {
          const i = infoTopico(t.id);
          i.estudado = s !== "estudado";
          if (!i.estudado) i.concluido = false;
          salvar(); rotear();
        },
      }, bolinha);
    const rotulo = { nao: "Não estudado", estudado: "Estudado · falta o resumo", concluido: "Concluído" }[s];
    const iconeStatus = { nao: icone("circle", 10), estudado: icone("clock-3", 11), concluido: icone("circle-check", 11) }[s];
    return el("div", { class: `topic-row${livre ? " editable" : ""}` },
      marcador,
      el("div", { class: "topic-info" },
        el("h3", {}, t.titulo),
        el("div", { class: "topic-badges" },
          el("span", { class: `status-badge ${c}` }, iconeStatus, rotulo),
          ult ? el("span", { class: "grade-badge" }, `Nota ${nota(ult.nota)}`) : null)),
      livre ? el("button", {
        type: "button", class: "btn btn-fantasma btn-toque-icone topic-more", title: "Editar tópico",
        "aria-label": `Editar ou apagar ${t.titulo}`, onclick: () => formTopico(m, t),
      }, icone("ellipsis", 18)) : null,
      el("button", {
        type: "button", class: "btn btn-toque-icone topic-icon-button",
        title: s === "concluido" ? "Ver resumo" : "Escrever resumo",
        "aria-label": `${s === "concluido" ? "Ver" : "Escrever"} resumo de ${t.titulo}`,
        onclick: () => abrirResumo(m, t, livre),
      }, icone(s === "concluido" ? "eye" : "pen-line", 16)));
  }

  // ---------- Questões de treino ----------
  const LETRAS = ["A", "B", "C", "D", "E", "F"];
  const filtroQuestoes = {};
  // Ordem das alternativas: embaralhada, mas sempre igual para a mesma questão.
  // (No questoes.js a primeira alternativa é a correta.)
  function ordemAlternativas(q) {
    let h = 2166136261;
    for (const c of q.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const aleatorio = () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ordem = q.alternativas.map((_, i) => i);
    for (let i = ordem.length - 1; i > 0; i--) {
      const j = Math.floor(aleatorio() * (i + 1));
      [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
    }
    return ordem;
  }
  const respostaDe = (q) => {
    const r = estado.questoes[q.id];
    return Number.isInteger(r) && r >= 0 && r < q.alternativas.length ? r : null;
  };
  const situacaoQuestao = (q) => {
    const r = respostaDe(q);
    return r === null ? "nao" : r === 0 ? "certa" : "errada";
  };

  function telaQuestoes(m) {
    const qs = QUESTOES[m.id] || [];
    const contar = (v) => qs.filter((q) => v === "todas" || situacaoQuestao(q) === v).length;
    const certas = contar("certa"), erradas = contar("errada");
    const respondidas = certas + erradas;
    const aproveitamento = pct(certas, respondidas);
    const atualF = filtroQuestoes[m.id] || "todas";
    const filtros = [["todas", "Todas"], ["nao", "Não respondidas"], ["errada", "Erradas"], ["certa", "Certas"]];
    const classeF = { nao: "", errada: "wrong", certa: "done" };

    const resumo = el("section", { class: "overview", "aria-label": "Seu desempenho nas questões" },
      el("div", { class: "overall" },
        anel(aproveitamento),
        el("div", {}, el("h2", {}, "Aproveitamento"),
          el("p", {}, respondidas ? `${certas} de ${respondidas} respondidas` : "Responda para ver", el("br"), "com acerto"))),
      ...[["done", "Certas", certas], ["wrong", "Erradas", erradas], ["", "Não respondidas", qs.length - respondidas]]
        .map(([c, rotulo, v]) => el("div", { class: "stat" },
          el("span", { class: "stat-label" }, el("i", { class: `status-dot ${c}` }), rotulo), el("strong", {}, v))));

    let confirmar = false;
    const zerar = el("button", {
      type: "button", class: "btn btn-contorno btn-toque", disabled: !respondidas,
      onclick: () => {
        if (!confirmar) { confirmar = true; zerar.lastChild.textContent = "Confirmar: apagar respostas"; zerar.classList.add("zerar-confirmar"); return; }
        for (const q of qs) delete estado.questoes[q.id];
        salvar(); rotear();
      },
    }, icone("rotate-ccw", 16), el("span", {}, "Zerar respostas"));

    const caixa = el("div", {});
    caixa.append(el("aside", { class: "questions-note" }, icone("lightbulb", 18, "steps-hint-icon"),
      el("p", {}, "Questões de treino sobre os temas da apostila de História do Brasil: Colônia, Império e República. Toque numa alternativa para ver se acertou e a explicação. Suas respostas ficam salvas.")));
    caixa.append(el("div", { class: "questions-toolbar" },
      el("div", { class: "topic-filters", role: "group", "aria-label": "Filtrar questões" },
        filtros.map(([v, rotulo]) => el("button", {
          type: "button", class: "topic-filter", "aria-pressed": String(atualF === v),
          onclick: () => { filtroQuestoes[m.id] = v; rotear(); },
        }, v !== "todas" ? el("i", { class: `status-dot ${classeF[v]}`, "aria-hidden": "true" }) : null,
        rotulo, el("span", { class: "filter-count" }, contar(v))))),
      zerar));
    if (contar(atualF) === 0) {
      caixa.append(el("p", { class: "empty-state", role: "status" },
        atualF === "errada" ? "Nenhuma questão errada. Muito bem!" : "Nenhuma questão neste filtro."));
    }

    const grupos = [];
    qs.forEach((q, i) => {
      let g = grupos.find((x) => x.nome === q.grupo);
      if (!g) { g = { nome: q.grupo, itens: [] }; grupos.push(g); }
      g.itens.push([q, i + 1]);
    });
    grupos.forEach((g, gi) => {
      const visiveis = g.itens.filter(([q]) => atualF === "todas" || situacaoQuestao(q) === atualF);
      if (!visiveis.length) return;
      const chave = `q:${m.id}:${g.nome}`;
      const aberta = !secoesFechadas.has(chave);
      const conteudo = el("div", { class: "question-list", id: `qsecao-${m.id}-${gi}`, hidden: !aberta },
        visiveis.map(([q, n]) => cartaoQuestao(q, n)));
      const certasG = g.itens.filter(([q]) => situacaoQuestao(q) === "certa").length;
      const botao = el("button", {
        type: "button", class: "section-toggle", "data-state": aberta ? "open" : "closed",
        "aria-expanded": String(aberta), "aria-controls": `qsecao-${m.id}-${gi}`,
        onclick: () => {
          const abrir = conteudo.hidden;
          conteudo.hidden = !abrir;
          botao.dataset.state = abrir ? "open" : "closed";
          botao.setAttribute("aria-expanded", String(abrir));
          if (abrir) secoesFechadas.delete(chave); else secoesFechadas.add(chave);
        },
      }, el("span", { class: "section-name" }, g.nome),
      el("span", { class: "section-count" }, `${certasG}/${g.itens.length} certas`),
      icone("chevron-down", 17, "section-chevron"));
      caixa.append(el("div", { class: "topic-section" }, el("h2", {}, botao), conteudo));
    });

    const percentual = pct(progresso(m.topicos).concluidos, m.topicos.length);
    return [el("div", { class: "subject-page" },
      el("a", { class: "back-link", href: "#/" }, icone("arrow-left", 15), "Todas as matérias"),
      el("section", { class: "page-intro" },
        el("div", { class: "subject-title" },
          iconeMateria(m),
          el("div", {},
            el("h1", {}, m.nome),
            el("p", {}, `${plural(qs.length, "questão", "questões")} de treino · ${plural(respondidas, "respondida", "respondidas")}`))),
        el("div", { class: "year-badge" }, icone("list-checks", 17), `${percentual}% do edital concluído`)),
      abasMateria(m, "questoes"),
      resumo,
      caixa)];
  }

  function cartaoQuestao(q, n) {
    const r = respostaDe(q);
    const respondida = r !== null;
    const ordem = ordemAlternativas(q);
    const letraCerta = LETRAS[ordem.indexOf(0)];
    const sit = situacaoQuestao(q);
    const alternativas = el("div", { class: "question-options", role: "group", "aria-label": `Alternativas da questão ${n}` },
      ordem.map((orig, pos) => {
        const estadoAlt = !respondida ? "" : orig === 0 ? "correct" : orig === r ? "wrong" : "faded";
        return el("button", {
          type: "button", class: `question-option ${estadoAlt}`.trim(), disabled: respondida,
          "aria-label": `${LETRAS[pos]}) ${q.alternativas[orig]}${estadoAlt === "correct" ? " (correta)" : estadoAlt === "wrong" ? " (sua resposta, errada)" : ""}`,
          onclick: () => { estado.questoes[q.id] = orig; salvar(); rotear(); },
        }, el("span", { class: "option-letter" },
          estadoAlt === "correct" ? icone("check", 14, "", 3) : estadoAlt === "wrong" ? icone("x", 14, "", 3) : LETRAS[pos]),
        el("span", { class: "option-text" }, q.alternativas[orig]));
      }));
    return el("article", { class: `question-card ${sit}`, id: `questao-${q.id}` },
      el("header", { class: "question-head" },
        el("span", { class: "question-number" }, `Questão ${n}`),
        el("span", { class: "question-theme" }, q.tema),
        respondida ? el("span", { class: `status-badge ${sit === "certa" ? "done" : "wrong"}` },
          icone(sit === "certa" ? "circle-check" : "circle-alert", 11), sit === "certa" ? "Você acertou" : "Você errou") : null),
      el("p", { class: "question-text" }, q.enunciado),
      alternativas,
      respondida ? el("div", { class: "question-answer", role: "status" },
        el("p", {}, el("strong", {}, `Gabarito: ${letraCerta}. `), q.explicacao),
        el("button", { type: "button", class: "btn btn-fantasma btn-p", onclick: () => { delete estado.questoes[q.id]; salvar(); rotear(); } },
          icone("rotate-ccw", 14), "Responder de novo")) : null);
  }

  // ---------- Formulários de Outros estudos ----------
  const dlgForm = document.getElementById("dlgForm");

  // Abre uma janelinha com campos. aoSalvar devolve um texto de erro ou nada (deu certo).
  function abrirFormulario({ titulo, descricao, campos, botao, aoSalvar, perigo }) {
    const erro = el("p", { class: "form-error", role: "alert", hidden: true });
    const valores = {};
    const blocos = campos.map((c) => {
      if (c.tipo === "icones") {
        valores[c.nome] = c.valor || ICONES_LIVRES[0][0];
        const opcoes = ICONES_LIVRES.map(([nome, tom]) => el("button", {
          type: "button", class: `icon-choice subject-icon tone-${tom}`, "aria-pressed": String(valores[c.nome] === nome),
          "aria-label": `Ícone ${nome}`, onclick: (e) => {
            valores[c.nome] = nome;
            opcoes.forEach((o) => o.setAttribute("aria-pressed", String(o === e.currentTarget)));
          },
        }, icone(nome, 20, "", 1.7)));
        return el("div", { class: "form-field" }, el("span", { class: "form-label" }, c.rotulo), el("div", { class: "icon-picker" }, opcoes));
      }
      const id = `campo-${c.nome}`;
      const listaId = c.sugestoes && c.sugestoes.length ? `${id}-lista` : null;
      const entrada = c.tipo === "textarea"
        ? el("textarea", { id, class: "form-input form-textarea", rows: 6, placeholder: c.placeholder || "" })
        : el("input", { id, class: "form-input", type: "text", placeholder: c.placeholder || "", maxlength: 300, list: listaId });
      entrada.value = c.valor || "";
      valores[c.nome] = () => entrada.value;
      return el("div", { class: "form-field" },
        el("label", { class: "form-label", for: id }, c.rotulo),
        entrada,
        c.dica ? el("small", { class: "form-hint" }, c.dica) : null,
        listaId ? el("datalist", { id: listaId }, c.sugestoes.map((v) => el("option", { value: v }))) : null);
    });
    const ler = () => Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, typeof v === "function" ? v() : v]));
    dlgForm.replaceChildren(el("form", { class: "form-panel", onsubmit: (e) => {
      e.preventDefault();
      const msg = aoSalvar(ler());
      if (msg) { erro.textContent = msg; erro.hidden = false; return; }
      dlgForm.close(); rotear();
    } },
    el("header", { class: "form-header" },
      el("div", {}, el("h2", {}, titulo), descricao ? el("p", {}, descricao) : null),
      el("button", { type: "button", class: "btn btn-fantasma btn-toque-icone", "aria-label": "Fechar", onclick: () => dlgForm.close() }, icone("x", 18))),
    blocos, erro,
    el("div", { class: "form-actions" },
      perigo ? el("button", { type: "button", class: "btn btn-contorno btn-toque form-danger", onclick: () => {
        if (confirm(perigo.confirmar)) { perigo.aoClicar(); dlgForm.close(); } } }, icone("trash-2", 16), perigo.rotulo) : null,
      el("button", { type: "button", class: "btn btn-contorno btn-toque", onclick: () => dlgForm.close() }, "Cancelar"),
      el("button", { type: "submit", class: "btn btn-primario btn-toque" }, botao))));
    dlgForm.showModal();
    const primeiro = dlgForm.querySelector("input, textarea");
    if (primeiro) primeiro.focus();
  }
  dlgForm.addEventListener("click", (e) => { if (e.target === dlgForm) dlgForm.close(); });

  function formMateria(m) {
    abrirFormulario({
      titulo: m ? "Editar matéria" : "Nova matéria",
      descricao: m ? null : "Crie uma matéria para organizar algo que você quer estudar fora do CFO.",
      campos: [
        { nome: "nome", rotulo: "Nome da matéria", valor: m && m.nome, placeholder: "Ex.: Tecnologia" },
        { nome: "icone", tipo: "icones", rotulo: "Ícone", valor: m && m.icone },
      ],
      botao: m ? "Salvar" : "Criar matéria",
      aoSalvar: ({ nome, icone: ic }) => {
        nome = nome.trim();
        if (!nome) return "Dê um nome para a matéria.";
        if (livres().some((x) => x !== m && normalizar(x.nome) === normalizar(nome))) return "Você já tem uma matéria com esse nome.";
        if (m) { m.nome = nome; m.icone = ic; salvar(); return; }
        const nova = { id: gerarId("livre"), nome, icone: ic, topicos: [] };
        livres().push(nova);
        salvar();
        location.hash = `#/outros/${nova.id}`;
      },
      perigo: m ? {
        rotulo: "Apagar matéria",
        confirmar: `Apagar "${m.nome}" com todos os tópicos, resumos e notas? Isso não pode ser desfeito.`,
        aoClicar: () => {
          m.topicos.forEach((t) => delete estado.topicos[t.id]);
          estado.livres = livres().filter((x) => x !== m);
          salvar();
          location.hash = "#/outros";
        },
      } : null,
    });
  }

  const secoesDe = (m) => [...new Set(m.topicos.map((t) => t.secao).filter(Boolean))];

  function formTopicos(m) {
    abrirFormulario({
      titulo: "Novos tópicos",
      descricao: m.nome,
      campos: [
        { nome: "lista", tipo: "textarea", rotulo: "Tópicos", placeholder: "Um tópico por linha. Ex.:\nO que é um algoritmo\nVariáveis e tipos de dados\nEstruturas de repetição", dica: "Pode colar vários de uma vez: cada linha vira um tópico." },
        { nome: "secao", rotulo: "Seção (opcional)", placeholder: "Ex.: Lógica de programação", dica: "Serve para agrupar os tópicos, como as seções do edital.", sugestoes: secoesDe(m) },
      ],
      botao: "Adicionar",
      aoSalvar: ({ lista, secao }) => {
        const titulos = lista.split("\n").map((l) => l.replace(/^\s*[-•*\d.)]+\s+/, "").trim()).filter(Boolean);
        if (!titulos.length) return "Escreva pelo menos um tópico.";
        if (titulos.length > 200) return "Coloque no máximo 200 tópicos de cada vez.";
        titulos.forEach((titulo) => m.topicos.push({ id: gerarId("livre-t"), titulo: titulo.slice(0, 300), secao: secao.trim().slice(0, 120) || null }));
        salvar();
      },
    });
  }

  function formTopico(m, t) {
    abrirFormulario({
      titulo: "Editar tópico",
      descricao: m.nome,
      campos: [
        { nome: "titulo", rotulo: "Tópico", valor: t.titulo },
        { nome: "secao", rotulo: "Seção (opcional)", valor: t.secao || "", sugestoes: secoesDe(m) },
      ],
      botao: "Salvar",
      aoSalvar: ({ titulo, secao }) => {
        titulo = titulo.trim();
        if (!titulo) return "O tópico precisa de um nome.";
        t.titulo = titulo.slice(0, 300); t.secao = secao.trim().slice(0, 120) || null;
        salvar();
      },
      perigo: {
        rotulo: "Apagar tópico",
        confirmar: `Apagar o tópico "${t.titulo}" com o resumo e as notas?`,
        aoClicar: () => {
          m.topicos = m.topicos.filter((x) => x !== t);
          delete estado.topicos[t.id];
          salvar(); rotear();
        },
      },
    });
  }

  function telaConfig() {
    const msg = el("p", { class: "settings-message", role: "status", hidden: true });
    const aviso = (texto, erro) => { msg.hidden = false; msg.textContent = texto; msg.className = `settings-message${erro ? " erro" : ""}`; };
    const arquivo = el("input", { type: "file", accept: ".json,application/json", hidden: true, "aria-label": "Importar backup",
      onchange: (e) => importar(e, aviso) });
    const item = (nomeIcone, titulo, sub, ...resto) => el("section", { class: "settings-item" },
      el("header", {}, icone(nomeIcone, 21), el("div", {}, el("h2", {}, titulo), el("p", {}, sub))), ...resto);
    return [el("div", { class: "settings-content" },
      el("section", { class: "page-intro" },
        el("div", {},
          el("div", { class: "eyebrow" }, "DO SEU JEITO"),
          el("h1", {}, "Ajustes"),
          el("p", {}, "Cuide da sua conta e do seu progresso."))),
      item("user-round", "Minha conta", "Seu progresso fica salvo na nuvem e aparece em qualquer aparelho em que você entrar.",
        el("div", { class: "account-email" },
          el("span", { class: "avatar" }, (usuario.email || "?").slice(0, 1).toUpperCase()),
          el("div", {}, el("b", {}, usuario.email), el("small", {}, "Conta conectada")),
          el("button", { type: "button", class: "btn btn-contorno btn-p", onclick: async () => { await sb.auth.signOut(); } },
            icone("log-out", 16), "Sair"))),
      item("download", "Backup dos estudos", "Uma cópia extra, em arquivo, por segurança.",
        el("p", {}, "Exporte seus tópicos e resumos ou importe um backup salvo anteriormente."),
        el("div", { class: "settings-actions" },
          el("button", { type: "button", class: "btn btn-contorno", onclick: () => { exportar(); aviso("Backup exportado com sucesso."); } },
            icone("download", 16), "Exportar"),
          el("button", { type: "button", class: "btn btn-contorno", onclick: () => arquivo.click() }, icone("upload", 16), "Importar"),
          arquivo),
        msg),
      item("rotate-ccw", "Recomeçar", "Um novo começo para seus estudos.",
        el("p", {}, "Apaga todo o progresso e os resumos da sua conta. As matérias que você criou em Outros estudos continuam, mas voltam para o zero. Exporte um backup antes de continuar."),
        el("div", { class: "settings-actions" },
          el("button", { type: "button", class: "btn btn-perigo", onclick: () => {
            if (confirm("Apagar todo o progresso? Isso não pode ser desfeito.")) {
              estado = normalizarEstado({ livres: estado.livres }); salvar(); rotear();
            }
          } }, icone("trash-2", 16), "Apagar progresso"))))];
  }

  function telaLogin() {
    let criando = false;
    const titulo = el("h1", {});
    const subtitulo = el("p", { class: "login-subtitle" });
    const email = el("input", { class: "form-input", type: "email", id: "email", placeholder: "seu@email.com", autocomplete: "email", required: true });
    const senha = el("input", { class: "form-input", type: "password", id: "senha", placeholder: "Mínimo 8 caracteres", autocomplete: "current-password", minlength: 8, required: true });
    const olho = el("button", { type: "button", class: "btn btn-fantasma btn-icone", "aria-label": "Mostrar senha",
      onclick: () => {
        const mostrar = senha.type === "password";
        senha.type = mostrar ? "text" : "password";
        olho.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
        olho.replaceChildren(icone(mostrar ? "eye-off" : "eye", 16));
      } }, icone("eye", 16));
    const enviar = el("button", { class: "btn btn-primario login-submit", type: "submit" });
    const trocar = el("button", { type: "button", class: "btn btn-contorno btn-largo", style: "height:44px", onclick: () => { criando = !criando; desenhar(); } });
    const msg = el("p", { class: "login-message", role: "status" });
    function desenhar() {
      titulo.textContent = criando ? "Seu próximo capítulo." : "Bom ter você de volta.";
      subtitulo.textContent = criando ? "Crie sua conta e comece sua preparação para o CFO 2026." : "Vamos dar mais um passo rumo à aprovação?";
      enviar.replaceChildren(criando ? "Criar conta" : "Entrar", icone("arrow-right", 16));
      trocar.textContent = criando ? "Já tenho conta" : "Criar conta";
      senha.autocomplete = criando ? "new-password" : "current-password";
      msg.textContent = ""; msg.className = "login-message";
    }
    async function agir(tipo) {
      msg.className = "login-message"; msg.textContent = "Aguarde…";
      const credenciais = { email: email.value.trim(), password: senha.value };
      if (!credenciais.email || credenciais.password.length < 8) {
        msg.className = "login-message erro"; msg.textContent = "Preencha o e-mail e uma senha com pelo menos 8 caracteres."; return;
      }
      const { data, error } = tipo === "entrar"
        ? await sb.auth.signInWithPassword(credenciais)
        : await sb.auth.signUp({ ...credenciais, options: { emailRedirectTo: location.origin } });
      if (error) {
        msg.className = "login-message erro";
        msg.textContent = /invalid login/i.test(error.message) ? "E-mail ou senha incorretos."
          : /not confirmed/i.test(error.message) ? "Confirme seu e-mail pelo link que enviamos antes de entrar."
          : error.message;
      } else if (tipo === "criar" && !data.session) {
        msg.className = "login-message ok"; msg.textContent = "Conta criada! Abra o link que enviamos para o seu e-mail e depois entre aqui.";
      }
    }
    desenhar();
    return el("div", { class: "login-wrap" },
      marca(), titulo, subtitulo,
      el("form", { onsubmit: (e) => { e.preventDefault(); agir(criando ? "criar" : "entrar"); } },
        el("label", { class: "form-label", for: "email" }, "E-mail"), email,
        el("label", { class: "form-label", for: "senha" }, "Senha"),
        el("div", { class: "password-wrap" }, senha, olho),
        enviar),
      msg,
      el("div", { class: "login-divider" }),
      trocar);
  }

  function exportar() {
    const blob = new Blob([JSON.stringify(estado, null, 2)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `meus-estudos-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
  }
  function importar(e, aviso) {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then((txt) => {
      const dados = JSON.parse(txt);
      if (!dados || typeof dados.topicos !== "object") throw new Error("formato");
      estado = normalizarEstado(dados);
      salvar(); aviso("Backup importado com sucesso.");
    }).catch(() => aviso("Não consegui ler esse arquivo. Escolha um backup válido do Meus Estudos.", true))
      .finally(() => { e.target.value = ""; });
  }

  // ---------- Painel de resumo ----------
  const dlg = document.getElementById("painelResumo");
  let atual = null;   // { m, t, campo, enviar, salvarBtn, area }
  let avaliando = false;

  function abrirResumo(m, t, livre) {
    const info = infoTopico(t.id);
    const campo = el("textarea", { id: "prTexto", class: "summary-field", placeholder: "Registre aqui o que você aprendeu sobre este tópico…" });
    campo.value = info.resumo || "";
    const medidor = el("progress", { max: MIN_CARACTERES, "aria-label": "Caracteres até o mínimo" });
    const textoMedidor = el("span", { "aria-live": "polite" });
    function medir() {
      const n = campo.value.trim().length;
      const pronto = n >= MIN_CARACTERES;
      medidor.value = Math.min(n, MIN_CARACTERES);
      medidor.className = pronto ? "ready" : "";
      textoMedidor.className = pronto ? "length-ready" : "";
      const falta = MIN_CARACTERES - n;
      textoMedidor.replaceChildren(...(pronto ? [icone("circle-check", 13), "Pronto para enviar"]
        : [`Faltam ${falta} ${falta === 1 ? "caractere" : "caracteres"}`]));
      enviar.disabled = !pronto || avaliando;
    }
    const area = el("div", {});
    const salvarBtn = el("button", { type: "button", class: "btn btn-contorno btn-toque", onclick: () => {
      infoTopico(t.id).resumo = campo.value; salvar();
      salvarBtn.replaceChildren(icone("check", 16), "Salvo");
      setTimeout(() => salvarBtn.replaceChildren(icone("save", 16), "Salvar rascunho"), 1500);
    } }, icone("save", 16), "Salvar rascunho");
    const enviar = el("button", { type: "button", class: "btn btn-primario btn-toque", onclick: enviarAvaliacao }, icone("send", 16), "Enviar para avaliação");
    campo.addEventListener("input", medir);

    atual = { m, t, campo, enviar, salvarBtn, area, livre: !!livre };
    dlg.replaceChildren(
      el("div", { class: "summary-body" },
        el("button", { type: "button", class: "btn btn-fantasma btn-toque-icone summary-close", "aria-label": "Fechar", onclick: fecharResumo }, icone("x", 18)),
        el("div", { class: "summary-subject" }, m.nome + (t.secao ? ` · ${t.secao}` : "")),
        el("h2", { class: "summary-heading", id: "prTopico" }, t.titulo),
        el("p", { class: "summary-label" }, "Meu resumo · escreva com suas palavras o que aprendeu. Com nota 7 ou mais, o tópico fica concluído."),
        el("label", { class: "sr-only", for: "prTexto" }, "Escreva seu resumo"),
        campo,
        el("div", { class: "length-meter" }, medidor, textoMedidor),
        area,
        tentativas(info)),
      el("div", { class: "summary-footer" }, salvarBtn, enviar));
    medir();
    const ult = ultimaAvaliacao(t.id);
    if (ult) mostrarResultado(ult);
    dlg.showModal();
    dlg.querySelector(".summary-body").scrollTop = 0;
  }
  function tentativas(info) {
    if (!info.avaliacoes || !info.avaliacoes.length) return null;
    return el("section", { class: "attempts", "aria-label": "Tentativas anteriores" },
      el("h3", {}, icone("history", 15), "Tentativas anteriores"),
      el("ol", {}, [...info.avaliacoes].reverse().map((a) => el("li", {},
        el("span", {}, a.data ? new Date(a.data).toLocaleDateString("pt-BR") : "—"),
        el("b", { class: a.nota >= NOTA_MINIMA ? "approved" : "below" }, `Nota ${nota(a.nota)}`)))));
  }
  function fecharResumo() { if (avaliando) return; dlg.close(); rotear(); }

  dlg.addEventListener("cancel", (e) => { if (avaliando) { e.preventDefault(); return; } setTimeout(rotear); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) fecharResumo(); }); // clique fora fecha

  async function enviarAvaliacao() {
    const { t, campo, enviar, area } = atual;
    const texto = campo.value.trim();
    const info = infoTopico(t.id);
    info.resumo = texto; salvar();
    if (texto.length < MIN_CARACTERES) {
      return mostrarErro(`O resumo precisa ter pelo menos ${MIN_CARACTERES} caracteres.`);
    }
    avaliando = true;
    enviar.disabled = true; atual.salvarBtn.disabled = true; campo.readOnly = true;
    enviar.replaceChildren(icone("loader-circle", 16, "girando"), "Corrigindo…");
    area.replaceChildren(el("div", { class: "grading-state", role: "status" },
      el("div", { class: "grading-orb", "aria-hidden": "true" }, icone("sparkles", 22)),
      el("p", {}, "A IA está corrigindo seu resumo…"),
      el("span", { class: "grading-dots", "aria-hidden": "true" }, el("i"), el("i"), el("i"))));
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) throw new Error("Sua sessão expirou. Entre de novo.");
      const r = await fetch("/api/avaliar", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ topicoId: atual.t.id, materia: atual.m.nome, secao: atual.t.secao, topico: atual.t.titulo, resumo: texto, area: atual.livre ? "outros" : "cfo" }),
      });
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(dados.erro || `Erro ${r.status}`);
      const avaliacao = { ...dados, data: new Date().toISOString() };
      info.avaliacoes.push(avaliacao);
      if (avaliacao.nota >= NOTA_MINIMA) { info.concluido = true; info.estudado = true; }
      salvar();
      mostrarResultado(avaliacao, true);
      const antigas = dlg.querySelector(".attempts");
      const novas = tentativas(info);
      if (antigas) antigas.replaceWith(novas); else area.after(novas);
    } catch (err) {
      mostrarErro(err.message === "Failed to fetch" ? "Sem conexão com o servidor." : err.message);
    } finally {
      avaliando = false;
      atual.salvarBtn.disabled = false; campo.readOnly = false;
      enviar.replaceChildren(icone("send", 16), "Enviar para avaliação");
      enviar.disabled = campo.value.trim().length < MIN_CARACTERES;
    }
  }

  function mostrarErro(msg) {
    atual.area.replaceChildren(el("div", { class: "result-error", role: "alert" }, msg));
  }
  function lista(titulo, iconeTitulo, classe, iconeItem, itens) {
    return [
      el("h3", {}, iconeTitulo, titulo),
      itens && itens.length
        ? el("ul", { class: `feedback-list ${classe}` }, itens.map((i) => el("li", {}, icone(iconeItem, 15), i)))
        : el("p", { class: "feedback-empty" }, "—"),
    ];
  }
  function mostrarResultado(a, rolar) {
    const aprovado = a.nota >= NOTA_MINIMA;
    const sec = el("section", { class: "result", "aria-label": "Resultado da avaliação" },
      el("div", { class: "result-top" },
        el("div", { class: `grade-circle ${aprovado ? "approved" : "below"}` },
          el("strong", {}, nota(a.nota)), el("small", {}, "de 10")),
        el("div", {},
          el("span", { class: `status-badge ${aprovado ? "done" : "studied"}` },
            icone(aprovado ? "circle-check" : "circle-alert", 12),
            aprovado ? "Aprovado · tópico concluído" : "Abaixo de 7 · tente de novo"),
          el("p", { class: "result-comment" }, a.comentario))),
      lista("Pontos fortes", icone("thumbs-up", 15, "", 2), "strengths", "circle-check", a.pontos_fortes),
      lista("O que faltou ou está incorreto", icone("circle-dashed", 15), "missing", "circle-alert", a.melhorias),
      !aprovado ? el("button", { type: "button", class: "btn btn-contorno btn-toque btn-largo", onclick: () => {
        const c = atual.campo; c.focus(); c.scrollIntoView({ behavior: "smooth", block: "center" }); c.setSelectionRange(c.value.length, c.value.length);
      } }, icone("pen-line", 16), "Melhorar meu resumo") : null,
      el("p", { class: "result-note" },
        a.data ? `Avaliado em ${new Date(a.data).toLocaleString("pt-BR")}. ` : "", "Nota mínima para aprovação: 7."));
    atual.area.replaceChildren(sec);
    if (rolar) requestAnimationFrame(() => sec.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  // ---------- Rotas ----------
  function rotear() {
    document.getElementById("carregando").hidden = true;
    const login = document.getElementById("telaLogin");
    const layout = document.getElementById("layout");
    if (!usuario) {
      layout.hidden = true;
      login.hidden = false;
      login.replaceChildren(telaLogin());
      return;
    }
    login.hidden = true; login.replaceChildren();
    layout.hidden = false;
    const hash = location.hash.replace(/^#/, "") || "/";
    const partes = hash.split("/").filter(Boolean);
    let tela, rota = "inicio", migalha = "CFO 2026", titulo = "Início";
    if (partes[0] === "materia") {
      const m = MATERIAS.find((x) => x.id === partes[1]);
      if (m && partes[2] === "questoes" && (QUESTOES[m.id] || []).length) {
        tela = telaQuestoes(m); migalha = "CFO 2026 · Questões"; titulo = `Questões de ${m.nome}`;
      } else {
        tela = telaMateria(m, "cfo"); migalha = "CFO 2026 · Matéria"; titulo = m ? m.nome : "Matéria";
      }
    } else if (partes[0] === "outros") {
      rota = "outros"; migalha = "Outros estudos"; titulo = "Outros estudos";
      if (partes[1]) {
        const m = livres().find((x) => x.id === partes[1]);
        tela = telaMateria(m, "outros"); migalha = "Outros estudos · Matéria"; titulo = m ? m.nome : "Matéria";
      } else tela = telaOutros();
    } else if (partes[0] === "config") { tela = telaConfig(); rota = "config"; migalha = "Ajustes"; titulo = "Ajustes"; }
    else tela = telaInicio();
    document.querySelectorAll("[data-rota]").forEach((a) => a.classList.toggle("active", a.dataset.rota === rota));
    document.getElementById("migalha").textContent = migalha;
    // Barra lateral: progresso da área aberta (CFO ou Outros estudos).
    const outros = rota === "outros";
    const geral = progresso((outros ? livres() : MATERIAS).flatMap((m) => m.topicos));
    const pg = pct(geral.concluidos, geral.total);
    document.getElementById("sidebarRotulo").textContent = outros ? "Outros estudos" : "Seu caminho no CFO";
    document.getElementById("sidebarPct").textContent = `${pg}%`;
    document.getElementById("sidebarBarra").value = pg;
    document.getElementById("avatar").textContent = (usuario.email || "?").slice(0, 1).toUpperCase();
    document.title = `${titulo} · Meus Estudos`;
    // Mantém a posição da tela ao marcar um tópico (só volta ao topo ao trocar de página).
    const y = window.scrollY;
    document.getElementById("app").replaceChildren(...tela);
    window.scrollTo(0, y);
  }
  window.addEventListener("hashchange", () => { rotear(); window.scrollTo(0, 0); });

  // Ao voltar para a aba, busca o progresso mais recente (ex.: estudou no celular, abriu no computador).
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && usuario && !timerNuvem && !dlg.open && !dlgForm.open) {
      await baixarNuvem(); rotear();
    }
  });

  async function entrou(user) {
    if (usuario && user && usuario.id === user.id) return;
    usuario = user;
    if (!usuario) { estado = normalizarEstado({}); rotear(); return; }
    estado = carregarLocal() || normalizarEstado({});
    rotear();                // mostra a cópia local na hora
    await baixarNuvem();     // e atualiza com a nuvem
    rotear();
  }
  sb.auth.onAuthStateChange((_evento, session) => {
    // Não chamar o Supabase direto aqui dentro (recomendação da biblioteca): agenda para depois.
    setTimeout(() => entrou(session ? session.user : null), 0);
  });
  const { data: { session } } = await sb.auth.getSession();
  await entrou(session ? session.user : null);
})();
