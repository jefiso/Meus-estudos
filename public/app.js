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
    const [nome, tom] = VISUAL[m.id] || ["book-open", "blue"];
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
  let estado = { topicos: {} };
  const chaveLocal = () => `${CHAVE_BASE}:${usuario.id}`;
  function carregarLocal() {
    try {
      const dados = JSON.parse(localStorage.getItem(chaveLocal()));
      if (dados && typeof dados.topicos === "object") return dados;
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
      estado = { topicos: data.dados.topicos };
      localStorage.setItem(chaveLocal(), JSON.stringify(estado));
      mostrarSync("ok");
      return true;
    }
    // Primeira vez na nuvem: leva junto o que já estava salvo neste navegador (versão antiga do site).
    const antigo = carregarLocal() || (() => {
      try { const v1 = JSON.parse(localStorage.getItem("meus-estudos-v1")); return v1 && v1.topicos ? { topicos: v1.topicos } : null; } catch (_) { return null; }
    })();
    if (antigo) { estado = antigo; salvar(); }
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

  function telaInicio() {
    const todos = MATERIAS.flatMap((m) => m.topicos);
    const p = progresso(todos);
    const grade = el("div", { class: "subject-grid" });
    const vazio = el("div", { class: "empty-state", hidden: true });
    const busca = el("input", {
      "aria-label": "Buscar matéria ou tópico", placeholder: "Buscar matéria ou tópico…", value: filtro,
      oninput: (e) => { filtro = e.target.value; desenharGrade(); },
    });
    function desenharGrade() {
      const f = normalizar(filtro.trim());
      const lista = MATERIAS.filter((m) => !f || normalizar(m.nome).includes(f) || m.topicos.some((t) => normalizar(t.titulo).includes(f)));
      grade.replaceChildren(...lista.map(cartaoMateria));
      vazio.hidden = lista.length > 0;
      vazio.textContent = `Nenhuma matéria encontrada para “${filtro}”.`;
    }
    desenharGrade();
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
          el("div", { class: "search-field" }, icone("search", 16), busca)),
        el("div", { class: "legend" },
          el("span", {}, el("i", { class: "status-dot done" }), "Concluído"),
          el("span", {}, el("i", { class: "status-dot studied" }), "Estudado · falta o resumo"),
          el("span", {}, el("i", { class: "status-dot" }), "Não estudado")),
        grade, vazio),
    ];
  }

  function cartaoMateria(m) {
    const p = progresso(m.topicos);
    return el("a", { class: "subject-card", href: `#/materia/${m.id}`, "aria-label": `Abrir ${m.nome}` },
      el("div", { class: "card-top" },
        iconeMateria(m),
        el("span", { class: "questions-tag" }, icone("list-checks", 13), `${m.questoes} ${m.questoes === 1 ? "questão" : "questões"}`)),
      el("h3", {}, m.nome),
      el("div", { class: "card-progress-label" },
        el("span", {}, el("strong", {}, p.concluidos), ` / ${p.total} concluídos`),
        el("b", {}, `${pct(p.concluidos, p.total)}%`)),
      el("progress", { value: p.concluidos, max: p.total || 1, "aria-label": `Progresso em ${m.nome}` }),
      el("div", { class: "card-footer" },
        el("span", {}, ...(p.estudados > 0
          ? [el("i", { class: "status-dot studied" }), `${p.estudados} aguardando resumo`]
          : p.concluidos === p.total && p.total > 0
            ? [icone("circle-check", 12), "Matéria concluída!"]
            : p.concluidos > 0
              ? [icone("circle-check", 12), "Continue de onde parou"]
              : [icone("circle-check", 12), "Vamos começar?"])),
        icone("arrow-right", 15)));
  }

  // Filtro de tópicos e seções fechadas ficam guardados enquanto a página estiver aberta.
  const filtroTopicos = {};
  const secoesFechadas = new Set();

  function telaMateria(id) {
    const m = MATERIAS.find((x) => x.id === id);
    if (!m) return [el("h1", {}, "Matéria não encontrada"), el("a", { class: "back-link", href: "#/" }, "Voltar ao início")];
    const p = progresso(m.topicos);
    const percentual = pct(p.concluidos, p.total);
    return [el("div", { class: "subject-page" },
      el("a", { class: "back-link", href: "#/" }, icone("arrow-left", 15), "Todas as matérias"),
      el("section", { class: "page-intro" },
        el("div", { class: "subject-title" },
          iconeMateria(m),
          el("div", {},
            el("h1", {}, m.nome),
            el("p", {}, `${m.questoes} questões na prova · ${m.topicos.length} tópicos no edital`))),
        el("div", { class: "year-badge" }, icone("list-checks", 17), `${percentual}% concluído`)),
      visaoGeral(p, "Seu progresso", [`${p.concluidos} de ${p.total} tópicos`, "concluídos nesta matéria"], false),
      el("header", { class: "subject-sticky-header", "aria-label": "Progresso da matéria" },
        el("div", { class: "sticky-subject-name" }, m.nome),
        el("span", { class: "sticky-subject-percent" }, `${percentual}%`),
        el("progress", { value: p.concluidos, max: p.total || 1, "aria-label": `Progresso em ${m.nome}` })),
      listaTopicos(m))];
  }

  function listaTopicos(m) {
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

    // Agrupa os tópicos pelas seções do edital (na ordem em que aparecem).
    const secoes = [];
    for (const t of m.topicos) {
      const nome = t.secao || "Conteúdo geral";
      let s = secoes[secoes.length - 1];
      if (!s || s.nome !== nome) { s = { nome, topicos: [] }; secoes.push(s); }
      s.topicos.push(t);
    }
    secoes.forEach((s, i) => {
      const visiveis = s.topicos.filter((t) => atualF === "todos" || statusDe(t.id) === atualF);
      if (!visiveis.length) return;
      const chave = `${m.id}:${i}`;
      const aberta = !secoesFechadas.has(chave);
      const conteudo = el("div", { class: "topic-list", id: `secao-${m.id}-${i}`, hidden: !aberta },
        visiveis.map((t) => linhaTopico(m, t)));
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

  function linhaTopico(m, t) {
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
    return el("div", { class: "topic-row" },
      marcador,
      el("div", { class: "topic-info" },
        el("h3", {}, t.titulo),
        el("div", { class: "topic-badges" },
          el("span", { class: `status-badge ${c}` }, iconeStatus, rotulo),
          ult ? el("span", { class: "grade-badge" }, `Nota ${nota(ult.nota)}`) : null)),
      el("button", {
        type: "button", class: "btn btn-toque-icone topic-icon-button",
        title: s === "concluido" ? "Ver resumo" : "Escrever resumo",
        "aria-label": `${s === "concluido" ? "Ver" : "Escrever"} resumo de ${t.titulo}`,
        onclick: () => abrirResumo(m, t),
      }, icone(s === "concluido" ? "eye" : "pen-line", 16)));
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
        el("p", {}, "Apaga todo o progresso e os resumos da sua conta. Exporte um backup antes de continuar."),
        el("div", { class: "settings-actions" },
          el("button", { type: "button", class: "btn btn-perigo", onclick: () => {
            if (confirm("Apagar todo o progresso? Isso não pode ser desfeito.")) {
              estado = { topicos: {} }; salvar(); rotear();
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
      estado = { topicos: dados.topicos };
      salvar(); aviso("Backup importado com sucesso.");
    }).catch(() => aviso("Não consegui ler esse arquivo. Escolha um backup válido do Meus Estudos.", true))
      .finally(() => { e.target.value = ""; });
  }

  // ---------- Painel de resumo ----------
  const dlg = document.getElementById("painelResumo");
  let atual = null;   // { m, t, campo, enviar, salvarBtn, area }
  let avaliando = false;

  function abrirResumo(m, t) {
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

    atual = { m, t, campo, enviar, salvarBtn, area };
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
        body: JSON.stringify({ topicoId: atual.t.id, materia: atual.m.nome, secao: atual.t.secao, topico: atual.t.titulo, resumo: texto }),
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
    let tela, rota = "inicio", migalha = "Visão geral";
    if (partes[0] === "materia") { tela = telaMateria(partes[1]); migalha = "Matéria"; }
    else if (partes[0] === "config") { tela = telaConfig(); rota = "config"; migalha = "Ajustes"; }
    else tela = telaInicio();
    document.querySelectorAll("[data-rota]").forEach((a) => a.classList.toggle("active", a.dataset.rota === rota));
    document.getElementById("migalha").textContent = migalha;
    const geral = progresso(MATERIAS.flatMap((m) => m.topicos));
    const pg = pct(geral.concluidos, geral.total);
    document.getElementById("sidebarPct").textContent = `${pg}%`;
    document.getElementById("sidebarBarra").value = pg;
    document.getElementById("avatar").textContent = (usuario.email || "?").slice(0, 1).toUpperCase();
    document.title = (migalha === "Matéria" ? (MATERIAS.find((x) => x.id === partes[1]) || {}).nome || "Matéria" : migalha === "Visão geral" ? "Início" : migalha) + " · Meus Estudos · CFO 2026";
    // Mantém a posição da tela ao marcar um tópico (só volta ao topo ao trocar de página).
    const y = window.scrollY;
    document.getElementById("app").replaceChildren(...tela);
    window.scrollTo(0, y);
  }
  window.addEventListener("hashchange", () => { rotear(); window.scrollTo(0, 0); });

  // Ao voltar para a aba, busca o progresso mais recente (ex.: estudou no celular, abriu no computador).
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && usuario && !timerNuvem && !dlg.open) {
      await baixarNuvem(); rotear();
    }
  });

  async function entrou(user) {
    if (usuario && user && usuario.id === user.id) return;
    usuario = user;
    if (!usuario) { estado = { topicos: {} }; rotear(); return; }
    estado = carregarLocal() || { topicos: {} };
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
