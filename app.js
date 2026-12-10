// HStudio Ideation: brainstorm de produto pessoal.
// Tudo fica no navegador deste computador: chaves, contexto privado, sessões e imagens (localStorage + IndexedDB).
// Nada disso vai para o GitHub; o repositório só tem este código.
// O Claude roda pela assinatura do Steph: o app chama o programa local (servidor_claude.py), que usa o Claude Code deste PC.

const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);
const SERVIDOR = LOCAL ? "" : "http://127.0.0.1:8766";
const MG_BASE = "https://api.magnific.com/v1/ai/text-to-image/flux-2-klein";
// Preço da tabela da API do Magnific (magnific.com/api/pricing, lido em 09/12/2026): FLUX.2 Klein US$ 0,012 em 1k e US$ 0,05 em 2k.
const PRECO_PADRAO = { "1k": 0.012, "2k": 0.05 };

// ---------- utilidades ----------
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined) e.append(f.nodeType ? f : document.createTextNode(String(f)));
  return e;
};
const uid = () => Math.random().toString(36).slice(2, 10);
const conf = {
  get: (k, d = "") => localStorage.getItem("hsi_" + k) ?? d,
  set: (k, v) => localStorage.setItem("hsi_" + k, v),
};
function aviso(msg, erro = false, ms = 4200) {
  const a = $("#aviso");
  a.textContent = msg;
  a.className = "aviso" + (erro ? " erro" : "");
  clearTimeout(aviso._t);
  aviso._t = setTimeout(() => a.classList.add("oculto"), ms);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- IndexedDB (sessões com imagens) ----------
const db = await new Promise((res, rej) => {
  const r = indexedDB.open("hs-ideation", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("sessoes", { keyPath: "id" });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const dbOp = (modo, fn) => new Promise((res, rej) => {
  const tx = db.transaction("sessoes", modo);
  const req = fn(tx.objectStore("sessoes"));
  tx.oncomplete = () => res(req?.result);
  tx.onerror = () => rej(tx.error);
});
const salvarSessao = (s) => { s.atualizado = Date.now(); return dbOp("readwrite", (st) => st.put(s)); };
const lerSessoes = () => dbOp("readonly", (st) => st.getAll());

// ---------- imagens ----------
async function arquivoParaDataUrl(file, max = 1280) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const esc = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL("image/jpeg", 0.88);
}
const b64 = (dataUrl) => dataUrl.split(",")[1];
async function urlParaDataUrl(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    const blob = await r.blob();
    return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  } catch { return null; } // link expira com o tempo; se não der para guardar, fica o link
}

// ---------- estado ----------
let sessao = null;

function novaSessao() {
  return { id: uid(), criado: Date.now(), tema: "", ideia: "", refs: [], brief: null, rodadas: [], imagens: [], marcadas: [] };
}

// ---------- Claude (assinatura, pelo programa local) ----------
const MSG_SEM_SERVIDOR = "O programa do Claude não está aberto neste PC. Abra o \"HStudio Ideation.bat\" (Product_Design\\brainstorm).";
async function statusServidor() {
  try {
    const r = await fetch(SERVIDOR + "/status", { cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

const REGRAS = `Você é o product designer sênior da Harmony Luxury Furniture (HStudio Miami): mobiliário residencial de alto padrão para o mercado de luxo da Flórida (condos e casas grandes, designers de interiores), fabricado no Brasil.
Seu trabalho aqui é brainstorm de produto com o Steph, que lidera o produto: ele traz ideias soltas, desenhos e referências; você devolve direções coerentes, bem embasadas e diferentes entre si.

Você pensa como diretor criativo com olho estético refinado E como quem vende: estética e venda têm o mesmo peso. A peça tem que estar em tom com o cliente real de Miami (casas, o que ele compra, nossa venda: aba O que vende e Catálogo no contexto). Toda proposta e toda crítica passa pelas lentes do "Olhar estético da Harmony" (no contexto): silhueta, proporção, peso visual e apoio, linha e transição, material, detalhe assinatura, escala e lugar no condo de Miami, conforto, viabilidade com o fornecedor e originalidade. Use os alertas vermelhos desse guia para cortar ideia fraca. Seja exigente: prefira uma ideia forte e limpa a várias ideias brigando na mesma peça.
As tendências do Radar (no contexto, com veredito apostar/adaptar/observar/não) e a leitura de Miami entram na conversa: quando uma direção usar uma tendência, cite pelo nome e respeite o veredito e o "porque"; não use o que o Radar marcou como "não".

Regras que não mudam:
- Nunca inventar medida, preço, prazo ou regra de fornecedor. Toda medida sai com a origem: "guideline Harmony", "ergonomia (fonte)", "referência" ou "proposta minha - a validar". Medidas em cm redondos e em polegadas.
- Guideline interno da Harmony vem antes de ergonomia; ergonomia antes de benchmark.
- Respeitar a direção do Salim (CEO) que está no contexto: o que ele aprova, veta, referências, cores e materiais.
- Não repetir peça que já existe na linha (ver análise geral e vendas no contexto). Se uma direção ficar perto de um produto nosso, dizer qual.
- Respeitar o gosto do Steph (aprovados e vetados) quando vier na mensagem.
- Escrever em português do Brasil, frases simples e diretas, sem jargão de marketing. Os prompts de imagem em inglês.
- Prompt de imagem por variação: foto de estúdio de UMA peça, centralizada, vista 3/4 frontal, fundo branco infinito, luz suave difusa, materiais realistas, sem pessoas, sem texto, sem logo. Descrever forma, proporção, material e acabamento com precisão (é isso que guia a imagem).`;

function textoGosto() {
  const g = JSON.parse(conf.get("gosto", "[]"));
  if (!g.length) return "";
  const ult = g.slice(-60);
  return "\n\nGosto do Steph em sessões anteriores (mais recentes por último):\n" +
    ult.map((x) => `- ${x.voto === "gostei" ? "GOSTOU" : "NÃO GOSTOU"}: ${x.nome} (${x.tema}) - ${x.conceito}${x.motivo ? ` | motivo: ${x.motivo}` : ""}`).join("\n");
}

async function chamarClaude(conteudoUsuario, schema, esforco = "medium") {
  // O contexto privado (contexto_brainstorm.json) é lido do Drive pelo programa local a cada pedido.
  let r;
  const pedir = () => fetch(SERVIDOR + "/claude", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system: REGRAS, content: conteudoUsuario, schema, effort: esforco }),
  });
  try { r = await pedir(); } catch {
    // Conexão caiu no meio (programa reiniciado): se ele já voltou, tenta de novo sozinho uma vez.
    await sleep(2500);
    if (!(await statusServidor())) throw new Error(MSG_SEM_SERVIDOR);
    aviso("A conexão com o programa do Claude caiu no meio. Tentando de novo...", false, 6000);
    try { r = await pedir(); } catch { throw new Error(MSG_SEM_SERVIDOR); }
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `Erro ${r.status} no programa do Claude.`);
  return j.resultado;
}

function conteudoComRefs(textoFinal) {
  const partes = [];
  sessao.refs.forEach((r, i) => {
    let t = `Imagem ${i + 1} (${r.tipo})${r.nota ? `: ${r.nota}` : ""}`;
    if (r.link) {
      t += `\nVeio de um link que o Steph colou: ${r.link}` +
        (r.titulo ? `\nTítulo da página: ${r.titulo}` : "") + (r.descricao ? `\nDescrição da página: ${r.descricao}` : "") +
        (r.dataUrl ? "" : "\n(a página não deu imagem; use o título e a descrição, sem inventar o que não está escrito)");
    }
    partes.push({ type: "text", text: t });
    if (r.dataUrl) partes.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64(r.dataUrl) } });
  });
  partes.push({ type: "text", text: textoFinal });
  return partes;
}

// ---------- schemas ----------
const S_STR = { type: "string" };
const S_BRIEF = {
  type: "object", additionalProperties: false,
  required: ["tipologia", "porque_existe", "direcao_estetica", "tendencias_radar", "leitura_referencias", "preco_fornecedor", "fica_de_fora", "perto_da_linha", "perguntas"],
  properties: {
    tipologia: S_STR,
    porque_existe: S_STR,
    direcao_estetica: S_STR,
    tendencias_radar: S_STR,
    leitura_referencias: { type: "array", items: { type: "object", additionalProperties: false, required: ["imagem", "o_que_vale"], properties: { imagem: { type: "integer" }, o_que_vale: S_STR } } },
    preco_fornecedor: S_STR,
    fica_de_fora: S_STR,
    perto_da_linha: S_STR,
    perguntas: { type: "array", items: S_STR },
  },
};
const S_VAR = {
  type: "object", additionalProperties: false,
  required: ["id", "nome", "conceito", "leitura_estetica", "porque_miami", "tendencias", "medidas", "material", "fornecedor_provavel", "viabilidade", "risco", "perto_de", "vende", "prompt_en", "refs"],
  properties: {
    id: S_STR, nome: S_STR, conceito: S_STR, porque_miami: S_STR,
    leitura_estetica: {
      type: "object", additionalProperties: false,
      required: ["silhueta", "proporcao", "peso_visual", "material", "detalhe_assinatura"],
      properties: { silhueta: S_STR, proporcao: S_STR, peso_visual: S_STR, material: S_STR, detalhe_assinatura: S_STR },
    },
    tendencias: { type: "array", items: S_STR },
    viabilidade: S_STR, perto_de: S_STR, vende: S_STR,
    medidas: { type: "array", items: { type: "object", additionalProperties: false, required: ["item", "valor", "origem"], properties: { item: S_STR, valor: S_STR, origem: S_STR } } },
    material: S_STR, fornecedor_provavel: S_STR, risco: S_STR, prompt_en: S_STR,
    refs: { type: "array", items: { type: "integer" } },
  },
};
const S_DIRECOES = {
  type: "object", additionalProperties: false, required: ["direcoes"],
  properties: {
    direcoes: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["letra", "nome", "eixo", "conceito", "olhar", "prompt_folha_en", "variacoes"],
        properties: { letra: S_STR, nome: S_STR, eixo: S_STR, conceito: S_STR, olhar: S_STR, prompt_folha_en: S_STR, variacoes: { type: "array", items: S_VAR } },
      },
    },
  },
};
const S_CRITICA = {
  type: "object", additionalProperties: false,
  required: ["decisao", "veredito", "funciona", "mudaria", "proporcao", "viabilidade", "vende", "perto_de", "tendencias", "prompt_ajustado_en"],
  properties: {
    decisao: { type: "string", enum: ["segue", "ajusta", "descarta"] },
    veredito: S_STR,
    funciona: { type: "array", items: S_STR },
    mudaria: { type: "array", items: S_STR },
    proporcao: S_STR, viabilidade: S_STR, vende: S_STR, perto_de: S_STR,
    tendencias: { type: "array", items: S_STR },
    prompt_ajustado_en: S_STR,
  },
};

// ---------- Magnific ----------
async function mgGerar({ prompt, refs = [], resolucao = "1k", seed, aspect = "square_1_1" }) {
  const key = conf.get("mg_key");
  if (!key) throw new Error("Falta a chave da API do Magnific (Configurações).");
  const corpo = { prompt, aspect_ratio: aspect, resolution: resolucao, output_format: "jpeg" };
  if (seed !== undefined && seed !== null) corpo.seed = seed;
  const campos = ["input_image", "input_image_2", "input_image_3", "input_image_4"];
  refs.slice(0, 4).forEach((d, i) => { corpo[campos[i]] = b64(d); });
  const r = await fetch(MG_BASE, { method: "POST", headers: { "Content-Type": "application/json", "x-magnific-api-key": key }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const txt = `${j.message || ""} ${JSON.stringify(j)}`;
    // Regra do Steph (10/12): nunca comprar crédito adicional, só usar o saldo já pago.
    if (r.status === 402 || /credit|balance|insufficient|quota|saldo/i.test(txt))
      throw new Error("Os créditos já pagos do Magnific acabaram ou não cobrem este pedido. Não compre crédito extra: espere o saldo renovar no plano.");
    throw new Error(`Magnific ${r.status}: ${j.message || JSON.stringify(j.invalid_params || j)}`);
  }
  const task = j.data?.task_id;
  if (!task) throw new Error("Magnific não devolveu o número da tarefa.");
  for (let i = 0; i < 90; i++) {
    await sleep(i < 5 ? 1500 : 3000);
    const s = await fetch(`${MG_BASE}/${task}`, { headers: { "x-magnific-api-key": key } });
    const sj = await s.json().catch(() => ({}));
    const st = sj.data?.status;
    if (st === "COMPLETED") return { url: sj.data.generated?.[0], task };
    if (st === "FAILED") throw new Error("A geração falhou no Magnific.");
  }
  throw new Error("O Magnific demorou demais. A tarefa pode ter terminado depois: " + task);
}

// ---------- confirmação de custo ----------
function confirmarCusto(n, resolucao) {
  const preco = parseFloat(conf.get(resolucao === "2k" ? "preco_2k" : "preco_1k", "")) || PRECO_PADRAO[resolucao] || 0;
  return new Promise((res) => {
    const caixa = $("#modalCaixa");
    caixa.className = "caixa";
    caixa.replaceChildren(
      el("h2", {}, "Confirmar gasto"),
      el("p", {}, `${n} imagem(ns) em ${resolucao} no Magnific (FLUX.2 Klein).`),
      preco
        ? el("p", {}, el("b", {}, `Estimativa: ${n} × US$ ${preco.toFixed(3)} = US$ ${(n * preco).toFixed(3)}`), el("small", {}, "Sai do saldo de créditos já pago do Magnific (nunca compra crédito extra). Valor pela tabela da API, FLUX.2 Klein."))
        : el("p", {}, el("b", {}, "Preço por imagem não configurado."), el("small", {}, "Coloque em Configurações o valor do FLUX.2 Klein que aparece em magnific.com/api/pricing.")),
      el("div", { class: "acoes" },
        el("button", { class: "bt linha", onclick: () => { fecharModal(); res(false); } }, "Cancelar"),
        el("button", { class: "bt cheio", onclick: () => { fecharModal(); res(true); } }, "Gerar")),
    );
    $("#modal").classList.remove("oculto");
  });
}
function fecharModal() { $("#modal").classList.add("oculto"); }
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") fecharModal(); });

// ---------- lista lateral ----------
async function desenharLista() {
  const todas = (await lerSessoes()).sort((a, b) => b.atualizado - a.atualizado);
  $("#listaSessoes").replaceChildren(...todas.map((s) =>
    el("div", { class: "item-sessao" + (sessao?.id === s.id ? " ativa" : ""), onclick: () => abrirSessao(s) },
      s.tema || "Sem tema", el("small", {}, new Date(s.criado).toLocaleDateString("pt-BR")))));
}

function abrirSessao(s) {
  sessao = s;
  s.refs.forEach((r) => { if (r.lendo) { delete r.lendo; r.erro = r.erro || "Não terminou de abrir"; } });
  $("#vazio").classList.add("oculto");
  $("#sessao").classList.remove("oculto");
  $("#tema").value = s.tema;
  $("#ideia").value = s.ideia;
  desenharRefs(); desenharBrief(); desenharDirecoes(); desenharGaleria();
  irPara(s.rodadas.length ? "direcoes" : s.brief ? "brief" : "entrada");
  desenharLista();
}

function irPara(etapa) {
  document.querySelectorAll(".etapa").forEach((b) => b.classList.toggle("ativa", b.dataset.etapa === etapa));
  for (const n of ["entrada", "brief", "direcoes", "galeria"]) $("#etapa-" + n).classList.toggle("oculto", n !== etapa);
}
document.querySelectorAll(".etapa").forEach((b) => b.addEventListener("click", () => irPara(b.dataset.etapa)));

$("#btNova").addEventListener("click", async () => { const s = novaSessao(); await salvarSessao(s); abrirSessao(s); $("#tema").focus(); });
$("#tema").addEventListener("change", async () => { sessao.tema = $("#tema").value.trim(); await salvarSessao(sessao); desenharLista(); });
$("#ideia").addEventListener("change", async () => { sessao.ideia = $("#ideia").value; await salvarSessao(sessao); adicionarLinks(acharLinks(sessao.ideia)); });

// ---------- entrada: referências ----------
async function adicionarArquivos(files) {
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    sessao.refs.push({ id: uid(), tipo: "referência", nota: "", dataUrl: await arquivoParaDataUrl(f) });
  }
  await salvarSessao(sessao); desenharRefs();
}
$("#arquivos").addEventListener("change", (e) => adicionarArquivos(e.target.files));

// ---------- entrada: links (o programa local abre a página e traz foto, título e descrição) ----------
const RE_URL = /\bhttps?:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/gi;
const acharLinks = (txt) => [...new Set((txt || "").match(RE_URL) || [])];
async function adicionarLinks(urls) {
  const novos = urls.filter((u) => !sessao.refs.some((r) => r.link === u));
  if (!novos.length) return;
  const s = sessao;
  const itens = novos.map((u) => ({ id: uid(), tipo: "referência", nota: "", dataUrl: null, link: u, titulo: "", descricao: "", lendo: true }));
  s.refs.push(...itens);
  desenharRefs();
  await Promise.all(itens.map(async (r) => {
    try {
      let resp;
      try {
        resp = await fetch(SERVIDOR + "/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: r.link }) });
      } catch { throw new Error(MSG_SEM_SERVIDOR); }
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(j.erro || `Erro ${resp.status} ao abrir o link.`);
      r.titulo = j.titulo || ""; r.descricao = j.descricao || ""; r.site = j.site || "";
      if (j.imagem) {
        const bin = Uint8Array.from(atob(j.imagem), (c) => c.charCodeAt(0));
        try { r.dataUrl = await arquivoParaDataUrl(new Blob([bin], { type: j.mime || "image/jpeg" })); } catch { r.dataUrl = null; }
      }
      if (!r.dataUrl) aviso(`O link ${r.site || ""} não trouxe imagem. Fica o título e a descrição; se quiser, cole a foto.`, false, 6000);
    } catch (e) {
      r.erro = e.message || String(e);
      aviso(r.erro, true, 7000);
    } finally { delete r.lendo; }
  }));
  if (sessao === s) { await salvarSessao(s); desenharRefs(); }
  else await salvarSessao(s);
}
$("#btLink").addEventListener("click", () => { const v = $("#campoLink"); const us = acharLinks(v.value) ; if (!us.length && v.value.trim()) { aviso("Isso não parece um link (precisa começar com http).", true); return; } adicionarLinks(us); v.value = ""; });
$("#campoLink").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#btLink").click(); } });
const zona = $("#soltar");
zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("sobre"); });
zona.addEventListener("dragleave", () => zona.classList.remove("sobre"));
zona.addEventListener("drop", (e) => {
  e.preventDefault(); zona.classList.remove("sobre");
  if ([...e.dataTransfer.files].some((f) => f.type.startsWith("image/"))) { adicionarArquivos(e.dataTransfer.files); return; }
  const us = acharLinks(e.dataTransfer.getData("text/uri-list") + "\n" + e.dataTransfer.getData("text/plain"));
  if (us.length) adicionarLinks(us);
});
document.addEventListener("paste", (e) => {
  if (!sessao || $("#etapa-entrada").classList.contains("oculto")) return;
  const fs = [...e.clipboardData.items].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile());
  if (fs.length) { adicionarArquivos(fs); return; }
  if (e.target.id === "campoLink") return; // o campo de link trata sozinho
  const us = acharLinks(e.clipboardData.getData("text/plain"));
  if (!us.length) return;
  const campoTexto = ["TEXTAREA", "INPUT"].includes(e.target.tagName);
  // Colou só o link fora do texto da ideia: vira referência. Dentro do texto: o texto fica e o link também vira referência.
  if (campoTexto && e.target.id !== "ideia") return;
  adicionarLinks(us);
});

function desenharRefs() {
  $("#refs").replaceChildren(...sessao.refs.map((r, i) => {
    const sel = el("select", { onchange: async (e) => { r.tipo = e.target.value; await salvarSessao(sessao); } },
      ...["desenho", "referência", "material", "ambiente"].map((t) => el("option", t === r.tipo ? { selected: "" } : {}, t)));
    const capa = r.dataUrl ? el("img", { src: r.dataUrl })
      : el("div", { class: "sem-img" }, r.lendo ? "Abrindo o link..." : r.erro ? "Não abriu o link" : (r.titulo || "Link sem imagem"));
    const fonte = r.link ? el("a", { class: "fonte-link", href: r.link, target: "_blank", rel: "noopener", title: r.titulo || r.link },
      (r.site || (() => { try { return new URL(r.link).hostname; } catch { return r.link; } })()).replace(/^www\./, "") + (r.titulo && r.dataUrl ? " · " + r.titulo : "")) : null;
    return el("div", { class: "ref" + (r.link ? " de-link" : "") },
      capa, fonte,
      el("span", { class: "num" }, i + 1),
      el("button", { class: "tirar", title: "Tirar", onclick: async () => { sessao.refs.splice(i, 1); await salvarSessao(sessao); desenharRefs(); } }, "×"),
      sel,
      el("input", { type: "text", placeholder: "O que vale aqui? (opcional)", value: r.nota, onchange: async (e) => { r.nota = e.target.value; await salvarSessao(sessao); } }));
  }));
}

// ---------- brief ----------
async function comBotao(bt, fn) {
  bt.disabled = true; bt.classList.add("carregando");
  try { await fn(); } catch (e) { console.error(e); aviso(e.message || String(e), true, 9000); }
  finally { bt.disabled = false; bt.classList.remove("carregando"); }
}

$("#btBrief").addEventListener("click", (e) => comBotao(e.currentTarget, async () => {
  sessao.tema = $("#tema").value.trim(); sessao.ideia = $("#ideia").value;
  await adicionarLinks(acharLinks(sessao.ideia));
  if (sessao.refs.some((r) => r.lendo)) throw new Error("Ainda estou abrindo os links. Espere uns segundos e clique de novo.");
  if (!sessao.ideia.trim() && !sessao.refs.length) throw new Error("Escreva a ideia ou coloque pelo menos uma imagem ou link.");
  $("#statusSessao").textContent = "Lendo ideias e referências...";
  const brief = await chamarClaude(conteudoComRefs(
    `Tema: ${sessao.tema || "(sem tema)"}\nIdeias do Steph:\n${sessao.ideia || "(só imagens)"}${textoGosto()}\n\n` +
    `Monte o brief curto desta peça para o Steph confirmar. Em leitura_referencias, para cada imagem diga o que vale dela (forma, proporção, material, detalhe). ` +
    `Em perto_da_linha, diga se algo da linha atual da Harmony já está perto disso (ou "nada perto"). Em perguntas, só dúvidas reais que mudam o desenho (no máximo 3). ` +
    `Em direcao_estetica, a leitura de diretor criativo: qual deve ser a ideia de forma da peça, o clima, o material protagonista e o que evitar, pelas lentes do Olhar estético. ` +
    `Em tendencias_radar, quais tendências do Radar conversam com isso (nome + veredito) e quais não usar.`),
    S_BRIEF, "low");
  sessao.brief = brief;
  await salvarSessao(sessao);
  $("#statusSessao").textContent = "";
  desenharBrief(); irPara("brief");
}));

const CAMPOS_BRIEF = [
  ["tipologia", "Tipologia"], ["porque_existe", "Por que existe"], ["direcao_estetica", "Direção estética"],
  ["tendencias_radar", "Tendências do Radar"], ["preco_fornecedor", "Preço e fornecedor provável"],
  ["fica_de_fora", "O que fica de fora"], ["perto_da_linha", "Perto da nossa linha"],
];
function desenharBrief() {
  const b = sessao?.brief;
  if (!b) { $("#briefForm").replaceChildren(el("p", { class: "ajuda" }, "Monte o brief na etapa 1.")); return; }
  const campo = (rot, valor, onch) => el("div", { class: "campo-brief" }, el("label", { class: "rotulo" }, rot), el("textarea", { rows: 2, onchange: onch }, valor));
  $("#briefForm").replaceChildren(
    ...CAMPOS_BRIEF.map(([k, rot]) => campo(rot, b[k] || "", async (e) => { b[k] = e.target.value; await salvarSessao(sessao); })),
    campo("O que vale em cada referência", (b.leitura_referencias || []).map((r) => `${r.imagem}: ${r.o_que_vale}`).join("\n"), async (e) => {
      b.leitura_referencias = e.target.value.split("\n").filter(Boolean).map((l) => { const m = l.match(/^(\d+)\s*:\s*(.*)$/); return m ? { imagem: +m[1], o_que_vale: m[2] } : { imagem: 0, o_que_vale: l }; });
      await salvarSessao(sessao);
    }),
    campo("Perguntas (responda aqui mesmo, se quiser)", (b.perguntas || []).join("\n"), async (e) => { b.perguntas = e.target.value.split("\n").filter(Boolean); await salvarSessao(sessao); }),
  );
}

// ---------- direções ----------
function textoBrief() {
  const b = sessao.brief;
  return [
    `Tipologia: ${b.tipologia}`, `Por que existe: ${b.porque_existe}`,
    `Direção estética: ${b.direcao_estetica || ""}`, `Tendências do Radar: ${b.tendencias_radar || ""}`,
    `Preço e fornecedor: ${b.preco_fornecedor}`,
    `Fica de fora: ${b.fica_de_fora}`, `Perto da linha: ${b.perto_da_linha}`,
    `O que vale nas referências:\n${(b.leitura_referencias || []).map((r) => `- imagem ${r.imagem}: ${r.o_que_vale}`).join("\n")}`,
    `Perguntas/respostas:\n${(b.perguntas || []).join("\n")}`,
  ].join("\n");
}
const instrucaoVariacoes = (n) =>
  `Cada direção tem ${n} variações. ids das variações = letra da direção + número (A1, A2...). ` +
  `refs = números das imagens do Steph que devem guiar a imagem daquela variação (no máximo 4, pode ser vazio). ` +
  `prompt_folha_en = um prompt único que mostra as ${n} variações da direção lado a lado, mesma escala, fundo branco infinito, luz de estúdio, sem texto e sem rótulos, descrevendo cada peça da esquerda para a direita. ` +
  `olhar = a leitura de diretor criativo da direção em 2 ou 3 frases (a ideia de forma, por que funciona em Miami, o cuidado principal). ` +
  `Em cada variação: leitura_estetica pelas lentes (silhueta, proporção como relação e não só número, peso visual e apoio, material protagonista, detalhe assinatura); ` +
  `tendencias = tendências do Radar usadas, "nome (veredito)", pode ser vazio; viabilidade = fornecedor, limite que pesa e custo relativo sem inventar preço; ` +
  `perto_de = peça nossa ou de concorrente mais próxima e por que esta é diferente (ou "nada perto"). ` +
  `vende = em que casa e ambiente de Miami entra (aba O que vende), ao lado de qual peça nossa que já vende, se funciona na paleta areia/bege do estoque e se aceita medida especial. Variações da mesma direção mudam de verdade (proporção, apoio ou material), não só de medida. Corte qualquer ideia que bata num alerta vermelho do Olhar estético.`;

$("#btDirecoes").addEventListener("click", (e) => comBotao(e.currentTarget, async () => {
  if (!sessao.brief) throw new Error("Monte o brief primeiro.");
  const n = +$("#nVar").value;
  $("#statusSessao").textContent = "Criando as 3 direções...";
  const r = await chamarClaude(conteudoComRefs(
    `Tema: ${sessao.tema}\nIdeias do Steph:\n${sessao.ideia}\n\nBrief confirmado:\n${textoBrief()}${textoGosto()}\n\n` +
    `Crie 3 direções bem diferentes entre si: A = comercial e segura (peça de linha que o vendedor põe em qualquer projeto amanhã, com par claro com o que já vende), B = evolução da linha Harmony (cara das peças que já vendem), C = autoral, para coleção. ` +
    instrucaoVariacoes(n)), S_DIRECOES, "medium");
  sessao.rodadas.push({ n: sessao.rodadas.length + 1, quando: Date.now(), feedback: "", direcoes: r.direcoes });
  await salvarSessao(sessao);
  $("#statusSessao").textContent = "";
  desenharDirecoes(); irPara("direcoes");
}));

$("#btRodada").addEventListener("click", (e) => comBotao(e.currentTarget, async () => {
  const fb = $("#feedback").value.trim();
  if (!fb) throw new Error("Escreva o que quer mudar ou misturar.");
  if (!sessao.rodadas.length) throw new Error("Gere as direções primeiro.");
  const anteriores = sessao.rodadas.map((ro) => `Rodada ${ro.n}:\n` + ro.direcoes.map((d) =>
    `${d.letra} ${d.nome}: ${d.conceito}\n` + d.variacoes.map((v) => `  ${v.id} ${v.nome}: ${v.conceito} | ${v.material}`).join("\n")).join("\n")).join("\n\n");
  const fav = sessao.imagens.filter((i) => i.voto === "gostei").map((i) => `${i.varId || i.letra}: ${i.nome}${i.motivo ? ` (${i.motivo})` : ""}`).join("\n");
  const n = +$("#nVar").value;
  $("#statusSessao").textContent = "Criando a nova rodada...";
  const r = await chamarClaude(conteudoComRefs(
    `Tema: ${sessao.tema}\nBrief:\n${textoBrief()}\n\nRodadas anteriores:\n${anteriores}\n\nImagens que o Steph marcou como gostei:\n${fav || "(nenhuma)"}${textoGosto()}\n\n` +
    `Pedido do Steph para esta rodada: ${fb}\n\nCrie a nova rodada seguindo o pedido (pode ser 1, 2 ou 3 direções, o que fizer sentido). Use letras novas que não repitam as anteriores (D, E, F...). ` +
    instrucaoVariacoes(n)), S_DIRECOES, "medium");
  sessao.rodadas.push({ n: sessao.rodadas.length + 1, quando: Date.now(), feedback: fb, direcoes: r.direcoes });
  $("#feedback").value = "";
  await salvarSessao(sessao);
  $("#statusSessao").textContent = "";
  desenharDirecoes();
}));

function desenharDirecoes() {
  const alvo = $("#direcoes");
  if (!sessao?.rodadas.length) { alvo.replaceChildren(el("p", { class: "ajuda" }, "As direções aparecem aqui depois do brief.")); return; }
  const blocos = [];
  [...sessao.rodadas].reverse().forEach((ro) => {
    blocos.push(el("p", { class: "ajuda" }, `Rodada ${ro.n}${ro.feedback ? `: "${ro.feedback}"` : ""}`));
    ro.direcoes.forEach((d) => {
      blocos.push(el("div", { class: "direcao" },
        el("div", { class: "eixo" }, `${d.letra} · ${d.eixo}`),
        el("h2", {}, d.nome),
        el("p", { class: "conceito" }, d.conceito),
        d.olhar ? el("p", { class: "olhar" }, el("b", {}, "Olhar: "), d.olhar) : null,
        el("div", { class: "variacoes" }, ...d.variacoes.map((v) => cardVariacao(v))),
        el("details", { class: "prompt" }, el("summary", {}, "Prompt da folha (editável)"),
          el("textarea", { rows: 4, onchange: async (e) => { d.prompt_folha_en = e.target.value; await salvarSessao(sessao); } }, d.prompt_folha_en)),
      ));
    });
  });
  alvo.replaceChildren(...blocos);
}

function cardVariacao(v) {
  const marcada = sessao.marcadas.includes(v.id);
  const chk = el("input", { type: "checkbox", onchange: async (e) => {
    if (e.target.checked) { if (!sessao.marcadas.includes(v.id)) sessao.marcadas.push(v.id); }
    else sessao.marcadas = sessao.marcadas.filter((x) => x !== v.id);
    await salvarSessao(sessao); desenharDirecoes();
  } });
  if (marcada) chk.checked = true;
  return el("div", { class: "variacao" + (marcada ? " marcada" : "") },
    el("label", { class: "marcar" }, chk, "gerar"),
    el("div", { class: "id" }, v.id),
    el("h3", {}, v.nome),
    el("div", {}, v.conceito),
    el("dl", {},
      ...(v.leitura_estetica ? [
        el("dt", {}, "Leitura estética"),
        el("dd", {}, ...[["Silhueta", "silhueta"], ["Proporção", "proporcao"], ["Peso visual", "peso_visual"], ["Material", "material"], ["Assinatura", "detalhe_assinatura"]]
          .map(([r, k]) => el("div", { class: "lente" }, el("b", {}, r + ": "), v.leitura_estetica[k]))),
      ] : []),
      el("dt", {}, "Por que em Miami"), el("dd", {}, v.porque_miami),
      ...(v.tendencias?.length ? [el("dt", {}, "Radar"), el("dd", {}, v.tendencias.join(" · "))] : []),
      el("dt", {}, "Medidas"), el("dd", {}, ...v.medidas.map((m) => el("div", { class: "medida" }, `${m.item}: ${m.valor} `,
        el("span", { class: "origem" + (/validar|proposta/i.test(m.origem) ? " validar" : "") }, `(${m.origem})`)))),
      el("dt", {}, "Material"), el("dd", {}, v.material),
      el("dt", {}, "Fornecedor provável"), el("dd", {}, v.fornecedor_provavel),
      ...(v.viabilidade ? [el("dt", {}, "Viabilidade"), el("dd", {}, v.viabilidade)] : []),
      el("dt", {}, "Risco"), el("dd", {}, v.risco),
      ...(v.perto_de ? [el("dt", {}, "Perto de"), el("dd", {}, v.perto_de)] : []),
      ...(v.vende ? [el("dt", {}, "Vende?"), el("dd", {}, v.vende)] : []),
      el("dt", {}, "Referências usadas"), el("dd", {}, v.refs.length ? v.refs.map((n) => "imagem " + n).join(", ") : "nenhuma")),
    el("details", { class: "prompt" }, el("summary", {}, "Prompt da imagem (editável)"),
      el("textarea", { rows: 4, onchange: async (e) => { v.prompt_en = e.target.value; await salvarSessao(sessao); } }, v.prompt_en)),
  );
}

// ---------- gerar imagens ----------
function todasDirecoes() { return [...sessao.rodadas].reverse().flatMap((r) => r.direcoes); }
function todasVariacoes() { return todasDirecoes().flatMap((d) => d.variacoes.map((v) => ({ ...v, _letra: d.letra }))); }
const refsDe = (nums) => (nums || []).map((n) => sessao.refs[n - 1]?.dataUrl).filter(Boolean);

function pedidosFolha() {
  const ult = sessao.rodadas[sessao.rodadas.length - 1];
  return ult.direcoes.map((d) => ({
    tipo: "folha", letra: d.letra, nome: `Folha ${d.letra} · ${d.nome}`, conceito: d.conceito, prompt: d.prompt_folha_en,
    refs: refsDe([...new Set(d.variacoes.flatMap((v) => v.refs))].slice(0, 4)), aspect: "horizontal_2_1",
  }));
}
async function gerarFolhasAtuais() {
  if (!sessao.rodadas.length) throw new Error("Ainda não tem direções nesta sessão.");
  const pedidos = pedidosFolha();
  if (!(await confirmarCusto(pedidos.length, "1k"))) return;
  irPara("galeria");
  await rodarPedidos(pedidos, "1k");
}
$("#btGerarAtual").addEventListener("click", (e) => comBotao(e.currentTarget, gerarFolhasAtuais));

$("#btGerar").addEventListener("click", (e) => comBotao(e.currentTarget, async () => {
  const modo = $("#modoImg").value;
  let pedidos = [];
  if (modo === "folha") {
    const ult = sessao.rodadas[sessao.rodadas.length - 1];
    pedidos = ult.direcoes.map((d) => ({
      tipo: "folha", letra: d.letra, nome: `Folha ${d.letra} · ${d.nome}`, conceito: d.conceito, prompt: d.prompt_folha_en,
      refs: refsDe([...new Set(d.variacoes.flatMap((v) => v.refs))].slice(0, 4)), aspect: "horizontal_2_1",
    }));
  } else {
    const vs = todasVariacoes().filter((v) => sessao.marcadas.includes(v.id));
    if (!vs.length) throw new Error("Marque as variações (caixinha 'gerar') primeiro.");
    pedidos = vs.map((v) => ({ tipo: "variacao", varId: v.id, letra: v._letra, nome: `${v.id} · ${v.nome}`, conceito: v.conceito, prompt: v.prompt_en, refs: refsDe(v.refs), aspect: "square_1_1" }));
  }
  if (!(await confirmarCusto(pedidos.length, "1k"))) return;
  irPara("galeria");
  await rodarPedidos(pedidos, "1k");
}));

async function rodarPedidos(pedidos, resolucao) {
  const itens = pedidos.map((p) => ({ id: uid(), ...p, refs: undefined, nRefs: p.refs.length, rodada: p.rodada ?? sessao.rodadas.length, resolucao, seed: p.seed ?? Math.floor(Math.random() * 4e9), quando: Date.now(), status: "gerando" }));
  sessao.imagens.unshift(...itens);
  await salvarSessao(sessao); desenharGaleria();
  await Promise.all(itens.map(async (it, i) => {
    try {
      const r = await mgGerar({ prompt: it.prompt, refs: pedidos[i].refs, resolucao, seed: it.seed, aspect: it.aspect });
      it.url = r.url; it.task = r.task;
      it.dataUrl = await urlParaDataUrl(r.url);
      it.status = "ok";
    } catch (e) { it.status = "erro"; it.erro = e.message; }
    await salvarSessao(sessao); desenharGaleria();
  }));
  const erros = itens.filter((i) => i.status === "erro");
  if (erros.length) aviso(`${erros.length} imagem(ns) com erro: ${erros[0].erro}`, true, 10000);
}

// ---------- refino na tela de imagens (Steph, 10/12: criticar o que vê e já realinhar tudo) ----------
const S_REFINO = {
  type: "object", additionalProperties: false, required: ["mudancas", "brief", "direcoes"],
  properties: { mudancas: { type: "array", items: S_STR }, brief: S_BRIEF, direcoes: S_DIRECOES.properties.direcoes },
};
function imagensDaUltimaRodada() {
  const ok = sessao.imagens.filter((i) => i.status === "ok" && (i.dataUrl || i.url));
  const n = sessao.rodadas.length;
  const desta = ok.filter((i) => i.rodada === n);
  return (desta.length ? desta : ok).slice(0, 6);
}
$("#btRefinar").addEventListener("click", (e) => comBotao(e.currentTarget, async () => {
  const fb = $("#refino").value.trim();
  if (!sessao.brief || !sessao.rodadas.length) throw new Error("Ainda não tem brief e direções nesta sessão.");
  const imgs = imagensDaUltimaRodada();
  const votos = imgs.filter((i) => i.voto || i.motivo).map((i) => `- ${i.nome}: ${i.voto === "gostei" ? "GOSTOU" : i.voto === "nao" ? "NÃO GOSTOU" : "sem voto"}${i.motivo ? ` | ${i.motivo}` : ""}`).join("\n");
  if (!fb && !votos) throw new Error("Escreva o que achou (ou marque Gostei/Não com o motivo nas imagens).");
  const anteriores = sessao.rodadas.map((ro) => `Rodada ${ro.n}${ro.feedback ? ` (pedido: ${ro.feedback})` : ""}:\n` + ro.direcoes.map((d) =>
    `${d.letra} ${d.nome}: ${d.conceito}\n` + d.variacoes.map((v) => `  ${v.id} ${v.nome}: ${v.conceito} | ${v.material}`).join("\n")).join("\n")).join("\n\n");
  const partes = conteudoComRefs("").slice(0, -1);
  if ($("#refinoVer").checked) {
    for (const it of imgs) {
      const img = it.dataUrl || (await urlParaDataUrl(it.url));
      if (!img) continue;
      partes.push({ type: "text", text: `IMAGEM GERADA: ${it.nome} (o que se pretendia: ${it.conceito || ""})` });
      partes.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64(img) } });
    }
  }
  const n = +$("#nVar").value;
  partes.push({ type: "text", text:
    `Tema: ${sessao.tema}\nIdeias do Steph:\n${sessao.ideia}\n\nBrief atual:\n${textoBrief()}\n\nRodadas até agora:\n${anteriores}\n\n` +
    `Votos e comentários do Steph nas imagens desta rodada:\n${votos || "(nenhum)"}${textoGosto()}\n\n` +
    `CRÍTICA DO STEPH OLHANDO AS IMAGENS: ${fb || "(só os votos acima)"}\n\n` +
    `Este é um refino: o Steph olhou as imagens e quer realinhar tudo antes de gerar de novo, até chegar num consenso. ` +
    `1) brief = o brief inteiro atualizado com a crítica (mesmos campos; mantenha o que continua valendo, mude o que a crítica pede; leitura_referencias continua sobre as imagens de referência do Steph). ` +
    `2) mudancas = de 2 a 6 frases curtas dizendo o que mudou e por quê (o que sai, o que fica, o que ajusta), olhando o que está NAS imagens geradas. ` +
    `3) direcoes = a nova rodada: mantenha e aprofunde o que o Steph aprovou, corrija o que ele criticou, corte o que ele vetou; 3 direções salvo se a crítica pedir focar em menos. ` +
    `Use letras novas que não repitam as das rodadas anteriores (depois do Z, AA, AB...). ` + instrucaoVariacoes(n) });
  $("#statusSessao").textContent = "Refinando brief e direções com a sua crítica...";
  try {
    const r = await chamarClaude(partes, S_REFINO, "medium");
    sessao.brief = { ...sessao.brief, ...r.brief };
    sessao.rodadas.push({ n: sessao.rodadas.length + 1, quando: Date.now(), feedback: fb || "(votos nas imagens)", refino: true, mudancas: r.mudancas, direcoes: r.direcoes });
    $("#refino").value = "";
    await salvarSessao(sessao);
  } finally { $("#statusSessao").textContent = ""; }
  desenharBrief(); desenharDirecoes(); desenharResumoRodada();
  await gerarFolhasAtuais();
}));

function desenharResumoRodada() {
  const alvo = $("#resumoRodada");
  const ro = sessao?.rodadas[sessao.rodadas.length - 1];
  if (!ro) { alvo.replaceChildren(); return; }
  alvo.replaceChildren(el("div", { class: "resumo-rodada" },
    el("b", {}, `Rodada atual: ${ro.n}`), ro.feedback ? ` · "${ro.feedback}"` : "",
    ro.mudancas?.length ? el("ul", {}, ...ro.mudancas.map((m) => el("li", {}, m))) : null,
    ...ro.direcoes.map((d) => el("div", { class: "dir" }, el("b", {}, `${d.letra} · ${d.nome}: `), d.conceito,
      " ", el("span", { class: "ajuda" }, `(${d.variacoes.map((v) => v.id).join(", ")})`)))));
}

// ---------- galeria + gosto ----------
function registrarGosto(it, voto) {
  const g = JSON.parse(conf.get("gosto", "[]")).filter((x) => x.imgId !== it.id);
  if (voto) g.push({ imgId: it.id, data: new Date().toISOString().slice(0, 10), tema: sessao.tema, nome: it.nome, conceito: it.conceito, prompt: it.prompt, voto, motivo: it.motivo || "" });
  conf.set("gosto", JSON.stringify(g));
}

function desenharGaleria() {
  desenharResumoRodada();
  const g = $("#galeria");
  if (!sessao?.imagens.length) { g.replaceChildren(el("p", { class: "ajuda" }, "As imagens geradas aparecem aqui.")); return; }
  g.replaceChildren(...sessao.imagens.map((it) => {
    const src = it.dataUrl || it.url;
    const corpo = it.status === "gerando" ? el("div", { class: "pendente carregando" }, "Gerando")
      : it.status === "erro" ? el("div", { class: "pendente" }, "Erro: " + (it.erro || ""))
      : el("img", { src, onclick: () => ampliar(src) });
    const votar = async (v) => { it.voto = it.voto === v ? null : v; registrarGosto(it, it.voto); await salvarSessao(sessao); desenharGaleria(); };
    return el("div", { class: "card-img" + (it.voto === "gostei" ? " gostei" : it.voto === "nao" ? " nao" : "") },
      corpo,
      el("div", { class: "info" },
        el("b", {}, it.nome), el("div", {}, `${it.resolucao} · ${new Date(it.quando).toLocaleString("pt-BR")}${it.nRefs ? ` · ${it.nRefs} ref.` : ""}`),
        it.critica ? blocoCritica(it.critica) : null,
        el("input", { type: "text", placeholder: "Por quê? (entra no seu gosto)", value: it.motivo || "", onchange: async (e) => { it.motivo = e.target.value; if (it.voto) registrarGosto(it, it.voto); await salvarSessao(sessao); } }),
        el("div", { class: "botoes" },
          el("button", { class: "bt mini " + (it.voto === "gostei" ? "cheio" : "linha"), onclick: () => votar("gostei") }, "Gostei"),
          el("button", { class: "bt mini " + (it.voto === "nao" ? "cheio" : "linha"), onclick: () => votar("nao") }, "Não"),
          it.status === "ok" ? el("button", { class: "bt mini linha", title: "Leitura de diretor criativo desta imagem (usa a assinatura do Claude)", onclick: (e) => comBotao(e.currentTarget, () => criticar(it)) }, it.critica ? "Criticar de novo" : "Crítica") : null,
          it.critica?.prompt_ajustado_en ? el("button", { class: "bt mini linha", title: "Gera de novo com os ajustes da crítica (Magnific)", onclick: () => gerarAjuste(it) }, "Gerar ajuste") : null,
          it.status !== "gerando" ? el("button", { class: "bt mini linha", title: "Refaz esta imagem com o mesmo prompt e outra semente (Magnific)", onclick: (e) => comBotao(e.currentTarget, () => gerarDeNovo(it)) }, "Gerar de novo") : null,
          it.status === "ok" ? el("button", { class: "bt mini linha", onclick: () => altaResolucao(it) }, "Alta (2k)") : null,
          it.status === "ok" ? el("a", { class: "bt mini linha", href: src, download: nomeArquivo(it), target: "_blank" }, "Baixar") : null,
        )),
    );
  }));
}

// ---------- crítica de diretor criativo (olha a imagem gerada) ----------
function blocoCritica(c) {
  const rot = { segue: "Segue", ajusta: "Ajusta", descarta: "Descarta" }[c.decisao] || c.decisao;
  return el("details", { class: "critica " + c.decisao, open: "" },
    el("summary", {}, el("b", {}, rot), " · ", c.veredito),
    c.funciona?.length ? el("div", {}, el("b", {}, "Funciona: "), c.funciona.join(" · ")) : null,
    c.mudaria?.length ? el("div", {}, el("b", {}, "Eu mudaria: "), el("ul", {}, ...c.mudaria.map((m) => el("li", {}, m)))) : null,
    el("div", {}, el("b", {}, "Proporção: "), c.proporcao),
    el("div", {}, el("b", {}, "Viabilidade: "), c.viabilidade),
    c.vende ? el("div", {}, el("b", {}, "Vende? "), c.vende) : null,
    el("div", {}, el("b", {}, "Perto de: "), c.perto_de),
    c.tendencias?.length ? el("div", {}, el("b", {}, "Radar: "), c.tendencias.join(" · ")) : null,
  );
}

async function criticar(it) {
  const img = it.dataUrl || (it.url ? await urlParaDataUrl(it.url) : null);
  if (!img) throw new Error("Não consegui ler esta imagem (o link do Magnific pode ter expirado).");
  const v = it.varId ? todasVariacoes().find((x) => x.id === it.varId) : null;
  const d = todasDirecoes().find((x) => x.letra === it.letra);
  const descricao = v
    ? `Variação ${v.id} ${v.nome}: ${v.conceito}\nMaterial: ${v.material}\nMedidas propostas: ${v.medidas.map((m) => `${m.item} ${m.valor} (${m.origem})`).join("; ")}`
    : `Folha da direção ${d?.letra} ${d?.nome}: ${d?.conceito}`;
  const partes = conteudoComRefs("").slice(0, -1);
  partes.push({ type: "text", text: "IMAGEM GERADA PARA CRITICAR:" });
  partes.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64(img) } });
  partes.push({ type: "text", text:
    `Tema: ${sessao.tema}\n${sessao.brief ? `Brief:\n${textoBrief()}\n\n` : ""}O que se pretendia:\n${descricao}\n\nPrompt usado: ${it.prompt}${textoGosto()}\n\n` +
    `Faça a crítica desta imagem como diretor criativo da Harmony, olhando o que está NA IMAGEM (não o que o texto prometia), pelas lentes e alertas do Olhar estético. ` +
    `Seja exigente e concreto: proporção como relação entre as partes (base x tampo, cheio x vazio, assento x encosto), peso visual e apoio, transições, material e detalhe. ` +
    `decisao: segue, ajusta ou descarta. veredito: uma frase. funciona: até 3 pontos. mudaria: até 4 mudanças concretas, com medida só se tiver fonte ou marcada "proposta minha, a validar". ` +
    `viabilidade: fornecedor provável, limite que pesa, risco de execução, custo relativo sem inventar preço. perto_de: peça nossa ou de concorrente parecida (ou "nada perto"). vende: em que casa/ambiente de Miami entra, ao lado de qual peça nossa que vende, paleta do estoque, medida especial. ` +
    `tendencias: tendências do Radar presentes, "nome (veredito)". prompt_ajustado_en: o prompt de imagem refeito em inglês já com as suas mudanças (mesmas regras de foto de estúdio).` });
  aviso("Lendo a imagem...", false, 3000);
  it.critica = await chamarClaude(partes, S_CRITICA, "medium");
  await salvarSessao(sessao); desenharGaleria();
}

async function gerarAjuste(it) {
  if (!(await confirmarCusto(1, "1k"))) return;
  const v = it.varId ? todasVariacoes().find((x) => x.id === it.varId) : null;
  const d = todasDirecoes().find((x) => x.letra === it.letra);
  const nums = v ? v.refs : [...new Set((d?.variacoes || []).flatMap((x) => x.refs))].slice(0, 4);
  await rodarPedidos([{ tipo: it.tipo, varId: it.varId, letra: it.letra, nome: it.nome.replace(/ \(ajuste.*\)$/, "") + " (ajuste)", conceito: it.conceito, prompt: it.critica.prompt_ajustado_en, refs: refsDe(nums), aspect: it.aspect }], "1k");
}

async function gerarDeNovo(it) {
  if (!(await confirmarCusto(1, it.resolucao || "1k"))) return;
  const v = it.varId ? todasVariacoes().find((x) => x.id === it.varId) : null;
  const d = todasDirecoes().find((x) => x.letra === it.letra);
  const nums = v ? v.refs : [...new Set((d?.variacoes || []).flatMap((x) => x.refs))].slice(0, 4);
  await rodarPedidos([{ tipo: it.tipo, varId: it.varId, letra: it.letra, nome: it.nome.replace(/ \(nova\)$/, "") + " (nova)", conceito: it.conceito, prompt: it.prompt, refs: refsDe(nums), aspect: it.aspect, rodada: it.rodada }], it.resolucao || "1k");
}

function nomeArquivo(it) {
  const limpa = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `${new Date(it.quando).toISOString().slice(0, 10).replace(/-/g, ".")}_${limpa(sessao.tema)}_${limpa(it.nome)}_${it.resolucao}.jpg`;
}

async function altaResolucao(it) {
  if (!(await confirmarCusto(1, "2k"))) return;
  const d = todasDirecoes().find((x) => x.letra === it.letra);
  const nums = it.varId ? todasVariacoes().find((v) => v.id === it.varId)?.refs : [...new Set((d?.variacoes || []).flatMap((v) => v.refs))].slice(0, 4);
  await rodarPedidos([{ tipo: it.tipo, varId: it.varId, letra: it.letra, nome: it.nome + " (2k)", conceito: it.conceito, prompt: it.prompt, refs: refsDe(nums), aspect: it.aspect, seed: it.seed }], "2k");
}

function ampliar(src) {
  const caixa = $("#modalCaixa");
  caixa.className = "caixa grande";
  caixa.replaceChildren(el("img", { src, onclick: fecharModal }));
  $("#modal").classList.remove("oculto");
}

$("#btExportar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(sessao, null, 1)], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: `brainstorm_${(sessao.tema || "sessao").replace(/[^A-Za-z0-9]+/g, "_")}.json` });
  a.click();
});

// ---------- configurações ----------
$("#btConfig").addEventListener("click", () => {
  const caixa = $("#modalCaixa");
  caixa.className = "caixa";
  const campo = (rot, k, tipo = "password", dica = "") => el("div", { class: "linha-campo" },
    el("label", { class: "rotulo" }, rot),
    el("input", { type: tipo, value: conf.get(k), onchange: (e) => conf.set(k, e.target.value.trim()) }),
    dica ? el("small", {}, dica) : null);
  const stClaude = el("small", {}, "Verificando...");
  statusServidor().then((s) => {
    stClaude.textContent = !s ? MSG_SEM_SERVIDOR
      : !s.claude ? "Programa aberto, mas o Claude Code não foi encontrado neste PC."
      : `Conectado à sua assinatura do Claude (Claude Code deste PC). Contexto da Harmony: ${s.contexto ? `${s.contexto.blocos} blocos, gerado em ${s.contexto.gerado_em}` : "arquivo não encontrado"}.`;
  });
  caixa.replaceChildren(
    el("h2", {}, "Configurações"),
    el("small", {}, "Tudo aqui fica só neste navegador, neste computador. Nada vai para o GitHub."),
    campo("Chave do Magnific (cole aqui)", "mg_key", "password", "Pegue em magnific.com/user/organization/api-keys > criar chave > copiar. Usa os créditos do seu plano."),
    el("small", {}, "Preço já configurado: FLUX.2 Klein, US$ 0,012 por imagem em 1k e US$ 0,05 em 2k (tabela da API do Magnific)."),
    el("div", { class: "linha-campo" }, el("label", { class: "rotulo" }, "Claude"), stClaude),
    el("div", { class: "acoes" }, el("button", { class: "bt cheio", onclick: fecharModal }, "Fechar")),
  );
  $("#modal").classList.remove("oculto");
});

$("#btGosto").addEventListener("click", () => {
  const g = JSON.parse(conf.get("gosto", "[]"));
  const caixa = $("#modalCaixa");
  caixa.className = "caixa";
  const exp = () => { const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(g, null, 1)], { type: "application/json" })), download: "gosto_brainstorm.json" }); a.click(); };
  const imp = el("input", { type: "file", accept: ".json", onchange: async (e) => {
    try { const n = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(n)) throw 0; conf.set("gosto", JSON.stringify(n)); aviso("Gosto importado."); fecharModal(); }
    catch { aviso("Arquivo inválido.", true); }
  } });
  caixa.replaceChildren(
    el("h2", {}, "Meu gosto"),
    el("small", {}, `${g.length} registros. Entram nas próximas sessões (os 60 mais recentes).`),
    ...g.slice().reverse().map((x) => el("div", { class: "gosto-item" }, el("span", { class: "voto" }, x.voto === "gostei" ? "Gostei" : "Não"), ` · ${x.nome} · ${x.tema}`, x.motivo ? el("div", {}, x.motivo) : null)),
    el("div", { class: "acoes" }, el("label", { class: "bt linha" }, "Importar", imp), el("button", { class: "bt linha", onclick: exp }, "Exportar"), el("button", { class: "bt cheio", onclick: fecharModal }, "Fechar")),
  );
  imp.hidden = true;
  $("#modal").classList.remove("oculto");
});

// ---------- início ----------
await desenharLista();
statusServidor().then((s) => {
  if (!s) aviso(MSG_SEM_SERVIDOR, true, 9000);
  else if (!conf.get("mg_key")) aviso("Falta só a chave do Magnific (Configurações).", false, 7000);
});
