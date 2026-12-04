/* Meus Estudos · CFO 2026
 * Site estático: o progresso fica salvo no navegador (localStorage).
 * A avaliação dos resumos é feita pela rota /api/avaliar (servidor), que chama o Claude.
 */
(function () {
  "use strict";

  const CHAVE = "meus-estudos-v1";
  const NOTA_MINIMA = 7;
  const MIN_CARACTERES = 150;
  const MATERIAS = window.MATERIAS || [];

  // ---------- Estado ----------
  function carregar() {
    try {
      const dados = JSON.parse(localStorage.getItem(CHAVE));
      if (dados && typeof dados === "object") return { topicos: {}, senha: "", ...dados };
    } catch (_) { /* dados corrompidos: começa do zero */ }
    return { topicos: {}, senha: "" };
  }
  let estado = carregar();
  function salvar() { localStorage.setItem(CHAVE, JSON.stringify(estado)); }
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
    const senha = el("input", { type: "password", value: estado.senha || "", placeholder: "Senha do site", autocomplete: "current-password" });
    const arquivo = el("input", { type: "file", accept: "application/json", hidden: true, onchange: importar });
    return [el("div", { class: "config" },
      el("div", { class: "cartao" },
        el("h2", {}, "Senha da avaliação por IA"),
        el("p", {}, "É a mesma senha que você colocou na variável APP_SENHA na Vercel. Ela impede que outras pessoas usem a sua cota do Claude."),
        el("div", { class: "linha" }, senha,
          el("button", { class: "primario", onclick: () => { estado.senha = senha.value; salvar(); alert("Senha salva neste aparelho."); } }, "Salvar"))),
      el("div", { class: "cartao" },
        el("h2", {}, "Backup do progresso"),
        el("p", {}, "O progresso fica salvo só neste navegador. Exporte um backup para levar do computador para o celular (ou o contrário)."),
        el("div", { class: "linha" },
          el("button", { class: "secundario", onclick: exportar }, "Exportar backup"),
          el("button", { class: "secundario", onclick: () => arquivo.click() }, "Importar backup"), arquivo)),
      el("div", { class: "cartao" },
        el("h2", {}, "Recomeçar"),
        el("p", {}, "Apaga todo o progresso e os resumos deste navegador."),
        el("div", { class: "linha" },
          el("button", { class: "perigo", onclick: () => {
            if (confirm("Apagar todo o progresso? Isso não pode ser desfeito.")) {
              const s = estado.senha; estado = { topicos: {}, senha: s }; salvar(); rotear();
            }
          } }, "Apagar progresso"))))];
  }

  function exportar() {
    const { senha, ...semSenha } = estado;
    const blob = new Blob([JSON.stringify(semSenha, null, 2)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `meus-estudos-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
  }
  function importar(e) {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then((txt) => {
      const dados = JSON.parse(txt);
      if (!dados || typeof dados.topicos !== "object") throw new Error("formato");
      estado = { ...dados, senha: estado.senha };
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
    if (!estado.senha) {
      return mostrarErro("Cadastre a senha do site em Ajustes antes de enviar.");
    }
    const btn = $("prEnviar");
    btn.disabled = true; btn.textContent = "Avaliando...";
    try {
      const r = await fetch("/api/avaliar", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-App-Senha": estado.senha },
        body: JSON.stringify({ materia: atual.m.nome, secao: atual.t.secao, topico: atual.t.titulo, resumo: texto }),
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
    box.replaceChildren(
      el("div", { class: "nota" }, `Nota ${a.nota}/10 · ${aprovado ? "Aprovado ✅" : "Ainda não 🔁"}`),
      el("div", {}, a.comentario),
      lista("Pontos fortes", a.pontos_fortes),
      lista("O que faltou ou está incorreto", a.melhorias),
      a.data ? el("small", {}, `Avaliado em ${new Date(a.data).toLocaleString("pt-BR")}`) : null);
  }

  // ---------- Rotas ----------
  function rotear() {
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
  rotear();
})();
