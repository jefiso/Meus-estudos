/* Meus Estudos · CFO 2026
 * Login e progresso na nuvem com o Supabase. Uma cópia fica no navegador para abrir rápido.
 * A avaliação dos resumos é feita pela rota /api/avaliar (servidor), que chama o Claude.
 */

(async function () {
  "use strict";
  const { createClient } = window.supabase; // biblioteca em public/vendor/ (servida pelo próprio site)

  const CHAVE_BASE = "meus-estudos-v2";
  const NOTA_MINIMA = 7;
  const MIN_CARACTERES = 150;
  const MATERIAS = window.MATERIAS || [];

  // ---------- Supabase ----------
  let sb = null;
  let usuario = null;
  try {
    const r = await fetch("/api/config");
    const cfg = await r.json();
    if (!r.ok) throw new Error(cfg.erro || "config");
    sb = createClient(cfg.supabaseUrl, cfg.supabaseKey);
  } catch (err) {
    document.getElementById("app").replaceChildren(el("div", { class: "aviso erro" },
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
    n.textContent = { salvando: "Salvando…", ok: "☁️ Salvo", erro: "⚠️ Salvo só neste aparelho" }[tipo] || "";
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

  // ---------- Utilidades de DOM ----------
  function el(tag, attrs, ...filhos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "checked") n.checked = !!v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const f of filhos.flat()) {
      if (f == null || f === false) continue;
      n.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return n;
  }
  function barra(p) {
    const pc = p.total ? (p.concluidos / p.total) * 100 : 0;
    const pe = p.total ? (p.estudados / p.total) * 100 : 0;
    return el("div", { class: "barra", role: "progressbar", "aria-valuenow": Math.round(pc), "aria-valuemin": 0, "aria-valuemax": 100 },
      el("div", { class: "concluido", style: `width:${pc}%` }),
      el("div", { class: "estudado", style: `width:${pe}%` }));
  }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  // ---------- Resumo geral ----------
  function renderResumoGeral() {
    const todos = MATERIAS.flatMap((m) => m.topicos);
    const p = progresso(todos);
    const alvo = document.getElementById("resumoGeral");
    alvo.replaceChildren(el("div", { class: "cartao-geral" },
      el("div", { class: "numeros" },
        el("span", {}, el("strong", {}, `${pct(p.concluidos, p.total)}%`), "do edital concluído"),
        el("span", {}, el("strong", {}, p.concluidos), "concluídos"),
        el("span", {}, el("strong", {}, p.estudados), "estudados (falta resumo)"),
        el("span", {}, el("strong", {}, p.total - p.concluidos - p.estudados), "não estudados")),
      barra(p)));
  }

  // ---------- Telas ----------
  let filtro = "";

  function telaInicio() {
    const busca = el("input", {
      type: "search", placeholder: "Buscar matéria ou tópico...", value: filtro,
      oninput: (e) => { filtro = e.target.value; desenharGrade(); },
    });
    const grade = el("div", { class: "grade" });
    function desenharGrade() {
      const f = filtro.trim().toLowerCase();
      grade.replaceChildren(...MATERIAS
        .filter((m) => !f || m.nome.toLowerCase().includes(f) || m.topicos.some((t) => t.titulo.toLowerCase().includes(f)))
        .map((m) => {
          const p = progresso(m.topicos);
          return el("a", { class: "materia", href: `#/materia/${m.id}` },
            el("h3", {}, m.nome),
            el("div", { class: "meta" },
              el("span", {}, `${p.concluidos}/${p.total} concluídos`),
              el("span", {}, `${m.questoes} questões`)),
            barra(p));
        }));
    }
    desenharGrade();
    return [el("div", { class: "filtros" }, busca), grade];
  }

  function telaMateria(id) {
    const m = MATERIAS.find((x) => x.id === id);
    if (!m) return [el("p", {}, "Matéria não encontrada. ", el("a", { href: "#/" }, "Voltar"))];
    const p = progresso(m.topicos);
    const lista = [];
    let secaoAnterior;
    m.topicos.forEach((t) => {
      if (t.secao && t.secao !== secaoAnterior) {
        lista.push(el("li", { class: "secao" }, t.secao));
        secaoAnterior = t.secao;
      }
      lista.push(linhaTopico(m, t));
    });
    return [
      el("a", { class: "voltar", href: "#/" }, "← Todas as matérias"),
      el("div", { class: "titulo-materia" },
        el("h1", {}, m.nome),
        el("span", { class: "meta" }, `${m.questoes} questões · ${pct(p.concluidos, p.total)}% concluído`)),
      el("div", { style: "margin:10px 0 4px" }, barra(p)),
      el("ul", { class: "topicos" }, lista),
    ];
  }

  function linhaTopico(m, t) {
    const s = statusDe(t.id);
    const rotulo = { nao: "Não estudado", estudado: "Estudado · falta o resumo", concluido: "Concluído" }[s];
    const info = estado.topicos[t.id];
    const ultimaNota = info && info.avaliacoes && info.avaliacoes.length ? info.avaliacoes[info.avaliacoes.length - 1].nota : null;
    return el("li", { class: `topico ${s}` },
      el("input", {
        type: "checkbox", checked: s !== "nao", "aria-label": "Marcar como estudado",
        title: s === "concluido" ? "Concluído (resumo aprovado)" : "Marcar como estudado",
        onchange: (e) => {
          const i = infoTopico(t.id);
          i.estudado = e.target.checked;
          if (!e.target.checked) i.concluido = false;
          salvar(); rotear();
        },
      }),
      el("div", {},
        el("div", { class: "nome" }, t.titulo),
        el("span", { class: `etiqueta ${s}` }, rotulo + (ultimaNota != null ? ` · nota ${ultimaNota}` : ""))),
      el("button", { class: "secundario btn-resumo", onclick: () => abrirResumo(m, t) },
        s === "concluido" ? "Ver resumo" : "Escrever resumo"));
  }

  function telaConfig() {
    const arquivo = el("input", { type: "file", accept: "application/json", hidden: true, onchange: importar });
    return [el("div", { class: "config" },
      el("div", { class: "cartao" },
        el("h2", {}, "Sua conta"),
        el("p", {}, `Você entrou como ${usuario.email}. Seu progresso fica salvo na nuvem e aparece em qualquer aparelho em que você entrar.`),
        el("div", { class: "linha" },
          el("button", { class: "secundario", onclick: async () => { await sb.auth.signOut(); } }, "Sair"))),
      el("div", { class: "cartao" },
        el("h2", {}, "Backup do progresso"),
        el("p", {}, "Uma cópia extra, em arquivo, por segurança."),
        el("div", { class: "linha" },
          el("button", { class: "secundario", onclick: exportar }, "Exportar backup"),
          el("button", { class: "secundario", onclick: () => arquivo.click() }, "Importar backup"), arquivo)),
      el("div", { class: "cartao" },
        el("h2", {}, "Recomeçar"),
        el("p", {}, "Apaga todo o progresso e os resumos da sua conta."),
        el("div", { class: "linha" },
          el("button", { class: "perigo", onclick: () => {
            if (confirm("Apagar todo o progresso? Isso não pode ser desfeito.")) {
              estado = { topicos: {} }; salvar(); rotear();
            }
          } }, "Apagar progresso"))))];
  }

  function telaLogin() {
    const email = el("input", { type: "email", placeholder: "seu@email.com", autocomplete: "email", required: true });
    const senha = el("input", { type: "password", placeholder: "Senha (mínimo 8 caracteres)", autocomplete: "current-password", minlength: 8, required: true });
    const msg = el("p", { class: "msg-login" });
    async function agir(tipo) {
      msg.className = "msg-login"; msg.textContent = "Aguarde…";
      const credenciais = { email: email.value.trim(), password: senha.value };
      if (!credenciais.email || credenciais.password.length < 8) {
        msg.className = "msg-login erro"; msg.textContent = "Preencha o e-mail e uma senha com pelo menos 8 caracteres."; return;
      }
      const { data, error } = tipo === "entrar"
        ? await sb.auth.signInWithPassword(credenciais)
        : await sb.auth.signUp({ ...credenciais, options: { emailRedirectTo: location.origin } });
      if (error) {
        msg.className = "msg-login erro";
        msg.textContent = /invalid login/i.test(error.message) ? "E-mail ou senha incorretos."
          : /not confirmed/i.test(error.message) ? "Confirme seu e-mail pelo link que enviamos antes de entrar."
          : error.message;
      } else if (tipo === "criar" && !data.session) {
        msg.className = "msg-login ok"; msg.textContent = "Conta criada! Abra o link que enviamos para o seu e-mail e depois entre aqui.";
      }
    }
    return [el("form", { class: "login", onsubmit: (e) => { e.preventDefault(); agir("entrar"); } },
      el("h1", {}, "Entrar"),
      el("p", {}, "Entre para ver e salvar seu progresso em qualquer aparelho."),
      email, senha,
      el("button", { class: "primario", type: "submit" }, "Entrar"),
      el("button", { class: "secundario", type: "button", onclick: () => agir("criar") }, "Criar conta"),
      msg)];
  }

  function exportar() {
    const blob = new Blob([JSON.stringify(estado, null, 2)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `meus-estudos-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
  }
  function importar(e) {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then((txt) => {
      const dados = JSON.parse(txt);
      if (!dados || typeof dados.topicos !== "object") throw new Error("formato");
      estado = { topicos: dados.topicos };
      salvar(); alert("Backup importado!"); location.hash = "#/";
    }).catch(() => alert("Não consegui ler esse arquivo de backup."));
  }

  // ---------- Painel de resumo ----------
  const dlg = document.getElementById("painelResumo");
  const $ = (id) => document.getElementById(id);
  let atual = null;

  function abrirResumo(m, t) {
    atual = { m, t };
    const info = infoTopico(t.id);
    $("prMateria").textContent = m.nome + (t.secao ? ` · ${t.secao}` : "");
    $("prTopico").textContent = t.titulo;
    $("prTexto").value = info.resumo || "";
    $("prContador").textContent = $("prTexto").value.length;
    const ult = info.avaliacoes[info.avaliacoes.length - 1];
    if (ult) mostrarResultado(ult); else $("prResultado").hidden = true;
    dlg.showModal();
  }
  function fecharResumo() { dlg.close(); rotear(); }

  $("prFechar").addEventListener("click", fecharResumo);
  dlg.addEventListener("cancel", () => setTimeout(rotear));
  $("prTexto").addEventListener("input", (e) => { $("prContador").textContent = e.target.value.length; });
  $("prSalvar").addEventListener("click", () => {
    infoTopico(atual.t.id).resumo = $("prTexto").value; salvar();
    $("prSalvar").textContent = "Salvo ✓";
    setTimeout(() => ($("prSalvar").textContent = "Salvar rascunho"), 1500);
  });
  $("prEnviar").addEventListener("click", enviarAvaliacao);

  async function enviarAvaliacao() {
    const texto = $("prTexto").value.trim();
    const info = infoTopico(atual.t.id);
    info.resumo = texto; salvar();
    if (texto.length < MIN_CARACTERES) {
      return mostrarErro(`O resumo precisa ter pelo menos ${MIN_CARACTERES} caracteres.`);
    }
    const btn = $("prEnviar");
    btn.disabled = true; btn.textContent = "Avaliando...";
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
      mostrarResultado(avaliacao);
    } catch (err) {
      mostrarErro(err.message === "Failed to fetch" ? "Sem conexão com o servidor." : err.message);
    } finally {
      btn.disabled = false; btn.textContent = "Enviar para avaliação";
    }
  }

  function mostrarErro(msg) {
    const box = $("prResultado");
    box.className = "resultado erro"; box.hidden = false;
    box.replaceChildren(el("div", {}, msg));
  }
  function lista(titulo, itens) {
    if (!itens || !itens.length) return null;
    return [el("h4", {}, titulo), el("ul", {}, itens.map((i) => el("li", {}, i)))];
  }
  function mostrarResultado(a) {
    const aprovado = a.nota >= NOTA_MINIMA;
    const box = $("prResultado");
    box.className = `resultado ${aprovado ? "aprovado" : "reprovado"}`; box.hidden = false;
    box.replaceChildren(...[
      el("div", { class: "nota" }, `Nota ${a.nota}/10 · ${aprovado ? "Aprovado ✅" : "Ainda não 🔁"}`),
      el("div", {}, a.comentario),
      lista("Pontos fortes", a.pontos_fortes),
      lista("O que faltou ou está incorreto", a.melhorias),
      a.data ? el("small", {}, `Avaliado em ${new Date(a.data).toLocaleString("pt-BR")}`) : null,
    ].flat().filter(Boolean));
  }

  // ---------- Rotas ----------
  function rotear() {
    const nav = document.querySelector(".topo nav");
    if (!usuario) {
      nav.hidden = true;
      document.getElementById("resumoGeral").replaceChildren();
      document.getElementById("app").replaceChildren(...telaLogin());
      return;
    }
    nav.hidden = false;
    const hash = location.hash.replace(/^#/, "") || "/";
    const partes = hash.split("/").filter(Boolean);
    let tela, rota = "inicio";
    if (partes[0] === "materia") tela = telaMateria(partes[1]);
    else if (partes[0] === "config") { tela = telaConfig(); rota = "config"; }
    else tela = telaInicio();
    document.querySelectorAll(".topo nav a").forEach((a) => a.classList.toggle("ativo", a.dataset.rota === rota));
    renderResumoGeral();
    document.getElementById("app").replaceChildren(...tela);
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
