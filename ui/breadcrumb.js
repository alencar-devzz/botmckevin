// ---------------------------------------------------------------------------
// SUBTÍTULO "Painel › Opção" E BOTÃO VOLTAR FORA DO CONTAINER (tudo do /menu)
//
// Duas coisas são feitas aqui, para TODAS as telas do /menu de uma vez:
//   1. Logo abaixo do título entra o caminho da tela:  Painel › Moderação › **Sistema de tickets**
//   2. O botão "Voltar" sai de dentro do container e fica numa linha própria, embaixo dele
//      (igual ao botão Buscar do menu principal).
//
// Quem chama isso é utils/menuDecorator.js (instalado no events/interactionCreate.js), que passa
// por aqui toda tela enviada em resposta a um botão, select ou modal do /menu.
// Uma tela só é considerada do /menu se tiver algum componente com id de um sistema da lista ROOTS.
// Sistema novo no /menu? Inclua uma linha em ROOTS e pronto.
// ---------------------------------------------------------------------------

const TYPE = { ActionRow: 1, Button: 2, Section: 9, TextDisplay: 10, Separator: 14, Container: 17 };

const COMUNIDADE = "Comunidade";
const MODERACAO = "Moderação";
const SELF = "Self";

// prefix/exact = id dos componentes da tela · trail = caminho depois de "Painel" (nomes curtos, só o essencial)
// home = nomes completos que o título da tela inicial do sistema pode ter (para não repetir no caminho)
const ROOTS = [
  // noArrows: o Status tem um par Ativar/Desativar por módulo; sem isso o 1º "Ativar" iria parar no título
  { prefix: "apar_", trail: ["Aparência"], home: ["Aparência e prefixo", "Aparência do bot"], noArrows: true },
  { prefix: "port_", trail: [COMUNIDADE, "Portaria"] },
  { prefix: "autoroles_", trail: [COMUNIDADE, "Auto-roles"] },
  { prefix: "pcfg_", trail: [COMUNIDADE, "Posts"], home: ["Posts e Instagram"] },
  { prefix: "chcfg_", trail: [COMUNIDADE, "Calls"], home: ["Gerenciador de calls"] },
  { prefix: "clcfg_", trail: [COMUNIDADE, "cl"], home: ["Comando cl"] },
  { prefix: "sptcfg_", trail: [COMUNIDADE, "Spotify"], home: ["Comando spotify"] },
  { prefix: "invcfg_", trail: [COMUNIDADE, "Convites"] },
  { prefix: "ausentes_", trail: [COMUNIDADE, "Ausentes"], home: ["Canal de ausentes"] },
  { prefix: "tcfg_", trail: [MODERACAO, "Tickets"], home: ["Sistema de tickets"] },
  { prefix: "logs_", trail: [MODERACAO, "Logs"], home: ["Logs e registros"] },
  { prefix: "rmcfg_", trail: [MODERACAO, "Cargos"], home: ["Gerenciamento de cargos"] },
  // só as telas de configuração (a mensagem pública usa bp_verify e não pode receber caminho)
  { prefix: "bp_panel", trail: [SELF, "Cargos por perfil"], home: ["Cargos por perfil"], noArrows: true },
  { prefix: "bp_token", trail: [SELF, "Cargos por perfil"], home: ["Cargos por perfil"], noArrows: true },
  { prefix: "bp_home", trail: [SELF, "Cargos por perfil"], home: ["Cargos por perfil"], noArrows: true },
  { prefix: "tp_panel", trail: [SELF, "Cargos por tag"], home: ["Cargos por tag"], noArrows: true },
  { prefix: "tp_home", trail: [SELF, "Cargos por tag"], home: ["Cargos por tag"], noArrows: true },
  { prefix: "nukecfg_", trail: [MODERACAO, "nnuke"], home: ["Comando nnuke"] },
  { prefix: "bumpcfg_", trail: [MODERACAO, "Bump"], home: ["Bump reminder"] },
  // noArrows: a tela já tem os próprios toggles (on3/off3) por recurso, não pode virar lista com setas
  { prefix: "pcall_", trail: ["Outros", "Presença em call"], home: ["Presença em call"], noArrows: true },
  { prefix: "em:", trail: [COMUNIDADE, "Evento de Moedas"], home: ["Evento de Moedas"] },
  // Criador de mensagens aberto pelo /menu (só ele tem a linha de navegação msg:hist:*)
  // noArrows: telas de navegação/editor que NÃO viram lista com setas (só as telas de configuração viram)
  { prefix: "msg:hist:", trail: ["Outros", "Criador de mensagens"], home: ["Criador de mensagens"], noArrows: true },
  { prefix: "cat:comunidade:", trail: [COMUNIDADE], home: ["Comunidade e interação"], noArrows: true },
  { prefix: "cat:moderacao:", trail: [MODERACAO], noArrows: true },
  { prefix: "cat:self:", trail: [SELF], noArrows: true },
];

const MAX_CRUMB = 45;

// ---------- texto ----------

// Remove emoji customizado, menções e símbolos de formatação (o subtítulo é só texto simples)
function cleanTitle(value) {
  const s = String(value ?? "")
    .replace(/<a?:\w+:\d+>/g, "")
    .replace(/<[@#&!][^>]*>/g, "")
    .replace(/[*_~`|>›\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > MAX_CRUMB ? `${s.slice(0, MAX_CRUMB - 1)}…` : s;
}

// Escapa o que o staff digitou na busca para não bagunçar a formatação
const escapeMd = (value) => String(value ?? "").replace(/([\\*_~`|>])/g, "\\$1").replace(/\s+/g, " ").trim();

const norm = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

// trail = [] -> "Painel" · ["Moderação"] -> "Painel › **Moderação**" · só o último fica em negrito
function crumbLine(trail = []) {
  const list = trail.filter(Boolean);
  if (!list.length) return "-# **Painel**";
  const head = list.slice(0, -1).map((t) => `${t} › `).join("");
  return `-# Painel › ${head}**${list[list.length - 1]}**`;
}

// Tela de resultados da busca: Painel › **Buscar** ticket
function searchCrumbLine(query) {
  return `-# Painel › **Buscar** ${escapeMd(query).slice(0, 60)}`;
}

const CRUMB_MARK = /(^|\n)-# (\*\*Painel\*\*|Painel › )/;

// ---------- detecção do sistema ----------

function collectCustomIds(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (typeof node.custom_id === "string") out.push(node.custom_id);
  if (Array.isArray(node.components)) node.components.forEach((c) => collectCustomIds(c, out));
  if (node.accessory) collectCustomIds(node.accessory, out);
  return out;
}

// Resolve o primeiro sistema (ROOTS) que aparece nos ids da tela
function detectRoot(components) {
  const ids = collectCustomIds({ components });
  for (const id of ids) {
    const root = ROOTS.find((r) => (r.exact ? id === r.exact : id.startsWith(r.prefix)));
    if (root) return root;
  }
  return null;
}

// ---------- montagem ----------

// Primeiro TextDisplay do container (direto ou dentro da primeira seção): é o título da tela
function findTitleDisplay(container) {
  for (const child of container.components ?? []) {
    if (child.type === TYPE.TextDisplay) return child;
    if (child.type === TYPE.Section) {
      const first = (child.components ?? []).find((c) => c.type === TYPE.TextDisplay);
      if (first) return first;
    }
  }
  return null;
}

function addCrumb(container, root) {
  const display = findTitleDisplay(container);
  if (!display || typeof display.content !== "string") return;
  if (CRUMB_MARK.test(display.content)) return; // já tem o subtítulo

  const match = display.content.match(/^(#{1,3}[ \t]+[^\n]*)/);
  if (!match) return; // primeira linha não é um título

  const trail = [...root.trail];
  const title = cleanTitle(match[1].replace(/^#{1,3}[ \t]+/, ""));
  const known = [trail[trail.length - 1], ...(root.home ?? [])].map(norm);
  if (title && !known.includes(norm(title))) trail.push(title);

  const rest = display.content.slice(match[1].length).replace(/^\n/, "");
  display.content = `${match[1]}\n${crumbLine(trail)}${rest ? `\n${rest}` : ""}`;
}

const isBack = (c) => c?.type === TYPE.Button && c.label === "Voltar" && typeof c.custom_id === "string";

// Tira o "Voltar" de dentro do container e devolve o botão (ou null)
function extractBack(containers) {
  const found = [];
  for (const container of containers) {
    for (const child of container.components ?? []) {
      if (child.type !== TYPE.ActionRow) continue;
      for (const button of child.components ?? []) if (isBack(button)) found.push({ container, row: child, button });
    }
  }
  if (!found.length) return null;

  const chosen = found[found.length - 1]; // o de baixo é o botão de navegação da tela
  for (const hit of found) {
    if (hit.button.custom_id !== chosen.button.custom_id) continue;
    hit.row.components = hit.row.components.filter((b) => b !== hit.button);
    if (!hit.row.components.length) {
      hit.container.components = hit.container.components.filter((c) => c !== hit.row);
    }
  }

  // Sobrou separador pendurado no fim do container? Tira.
  for (const container of containers) {
    const list = container.components ?? [];
    while (list.length && list[list.length - 1].type === TYPE.Separator) list.pop();
  }
  return chosen.button;
}


// ---------- botões à direita (estilo lista com seta) ----------
//
// Nas telas de CONFIGURAÇÃO, cada linha de botões vira uma lista: o nome da opção à esquerda e, à direita,
// um botão só com a seta. O custom_id, o estilo (verde, vermelho, azul) e o estado desativado de cada botão
// são mantidos, então os handlers continuam funcionando sem mudar nada.
//
// O Discord só aceita 40 componentes por mensagem (contando tudo que está dentro). Cada opção em lista
// custa 3 (seção + texto + botão) contra 1 do botão solto, então a conversão vai de cima para baixo e
// para quando o limite chegaria. Telas muito cheias ficam com as últimas linhas como botões normais.
const ARROW_EMOJI = { name: "right2", id: "1576686028587012217" };
const ON_EMOJI = { name: "on3", id: "1576686157457264662" };
const OFF_EMOJI = { name: "off3", id: "1576686163555524619" };
const MAX_COMPONENTS = 40;

function countComponents(node) {
  if (!node || typeof node !== "object") return 0;
  let total = 1;
  if (Array.isArray(node.components)) for (const child of node.components) total += countComponents(child);
  if (node.accessory) total += countComponents(node.accessory);
  return total;
}

const emojiMarkup = (emoji) => {
  if (!emoji) return "";
  if (emoji.id) return `<${emoji.animated ? "a" : ""}:${emoji.name ?? "e"}:${emoji.id}> `;
  return emoji.name ? `${emoji.name} ` : "";
};

// Linha só de botões comuns com texto (sem link, sem botão só de ícone, sem contador de página)
function isArrowRow(row) {
  const list = row?.components ?? [];
  if (row?.type !== TYPE.ActionRow || !list.length) return false;
  return list.every(
    (b) =>
      b?.type === TYPE.Button &&
      b.style !== 5 &&
      !b.url &&
      typeof b.custom_id === "string" &&
      typeof b.label === "string" &&
      b.label.trim() &&
      !/^\d+\s*\/\s*\d+$/.test(b.label.trim())
  );
}

const cleanLabel = (label) => String(label).replace(/[*_~`|]/g, "").replace(/\s+/g, " ").trim();
const YES = /^(sim|ativad[oa]|ligad[oa]|on)$/i;
const NO = /^(n[aã]o|desativad[oa]|desligad[oa]|off)$/i;

// Qual emoji o botão mostra: chave ligada/desligada (estado atual) ou a seta.
//   "Desativar" / "Lembrete: Sim"  -> ligado (on)
//   "Ativar"    / "Lembrete: Não"  -> desligado (off)
function stateOf(label) {
  const clean = cleanLabel(label);
  if (/^desativar\b/i.test(clean) || /^desligar\b/i.test(clean)) return "on";
  if (/^ativar\b/i.test(clean) || /^ligar\b/i.test(clean)) return "off";
  const cut = clean.lastIndexOf(":");
  if (cut > 0) {
    const value = clean.slice(cut + 1).trim();
    if (YES.test(value)) return "on";
    if (NO.test(value)) return "off";
  }
  return null;
}

const toggleEmoji = (state) => ({ ...(state === "on" ? ON_EMOJI : OFF_EMOJI) });

function makeAccessory(button, emoji) {
  const accessory = { type: TYPE.Button, style: 2, custom_id: button.custom_id, emoji };
  if (button.disabled) accessory.disabled = true;
  return accessory;
}

// "Lembrete: Sim" -> título "Lembrete" e valor "Sim" na linha de baixo
function arrowSection(button) {
  const clean = cleanLabel(button.label);
  const cut = clean.indexOf(":");
  const hasValue = cut > 0 && cut < clean.length - 1;
  const title = hasValue ? clean.slice(0, cut).trim() : clean;
  const value = hasValue ? clean.slice(cut + 1).trim() : "";
  const content = `${emojiMarkup(button.emoji)}**${title}**${value ? `\n-# ${value}` : ""}`;

  const state = stateOf(button.label);
  return {
    type: TYPE.Section,
    components: [{ type: TYPE.TextDisplay, content }],
    accessory: makeAccessory(button, state ? toggleEmoji(state) : { ...ARROW_EMOJI }),
  };
}

// Botão geral de ligar/desligar o sistema: "Ativar" / "Desativar" / "Ligar" / "Desligar" (aceita "comando", "menu"
// e "sistema" depois). Vai SEMPRE para o canto direito do título da tela.
const isMasterToggle = (b) => /^(ativar|desativar|ligar|desligar)( comando| menu| sistema)?$/i.test(cleanLabel(b?.label ?? ""));

// Quando o botão geral está numa linha de ajuste (texto + botão ao lado), vários botões da tela podem ter o
// mesmo rótulo ("Carteira: Ativar"). Só sobe o que tem id de botão geral: xxx_toggle, xxx:toggle, xxx_toggle:enabled, xxx_master...
const MASTER_ID = /(^|[_:])(toggle|master)(:(enabled|all))?$/;

const isInteractive = (c) => c.type === TYPE.ActionRow || c.type === TYPE.Section;

function pullMasterToggle(containers) {
  // 1) botão numa linha de botões (ActionRow)
  for (const container of containers) {
    for (const child of container.components ?? []) {
      if (!isArrowRow(child)) continue;
      const found = child.components.find(isMasterToggle);
      if (!found) continue;
      child.components = child.components.filter((b) => b !== found);
      container.components = container.components.filter((c) => c !== child || child.components.length > 0);
      return found;
    }
  }

  // 2) botão na linha de ajuste "Ajustes rápidos" (Section com o botão ao lado do texto)
  for (const container of containers) {
    for (const child of container.components ?? []) {
      const accessory = child.type === TYPE.Section ? child.accessory : null;
      if (!accessory || accessory.type !== TYPE.Button) continue;
      if (!isMasterToggle(accessory) || !MASTER_ID.test(String(accessory.custom_id ?? ""))) continue;

      container.components = container.components.filter((c) => c !== child);
      // Sobrou só o subtítulo ("Ajustes rápidos") sem nenhuma opção? Tira o container vazio.
      if (!container.components.some(isInteractive)) container.components = [];
      return accessory;
    }
  }
  return null;
}

function applyArrowRows(items) {
  const containers = items.filter((c) => c.type === TYPE.Container);
  if (!containers.length) return;
  let total = items.reduce((sum, item) => sum + countComponents(item), 0);

  // ligar/desligar do sistema no canto superior direito do título (se o título for texto solto)
  const head = containers[0];
  const first = head.components?.[0];
  if (first?.type === TYPE.TextDisplay && total + 2 <= MAX_COMPONENTS) {
    const master = pullMasterToggle(containers);
    if (master) {
      const state = stateOf(master.label);
      head.components[0] = {
        type: TYPE.Section,
        components: [first],
        accessory: makeAccessory(master, toggleEmoji(state)),
      };
      total += 2;
    }
  }
}

// Recebe os components de uma resposta (builders ou JSON) e devolve a versão final.
// Telas que não são do /menu voltam exatamente como entraram.
function decorateComponents(components) {
  if (!Array.isArray(components) || !components.length) return components;

  const json = components.map((c) => (typeof c?.toJSON === "function" ? c.toJSON() : c));
  if (!json.some((c) => c?.type === TYPE.Container)) return components;

  const root = detectRoot(json);
  if (!root) return components;

  const copy = structuredClone(json);
  const containers = copy.filter((c) => c.type === TYPE.Container);

  addCrumb(containers[0], root);

  const back = extractBack(containers);
  const result = copy.filter((c) => c.type !== TYPE.Container || (c.components ?? []).length > 0);
  if (back) result.push({ type: TYPE.ActionRow, components: [back] });

  if (!root.noArrows) applyArrowRows(result);
  // applyArrowRows pode ter esvaziado um container (a linha do botão geral era a única opção dele)
  return result.filter((c) => c.type !== TYPE.Container || (c.components ?? []).length > 0);
}

module.exports = { crumbLine, searchCrumbLine, decorateComponents, ROOTS, detectRoot };
