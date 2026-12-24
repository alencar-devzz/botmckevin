// Estilo central das telas de configuração (estilo Bya):
// título + caminho no 1º container, seções com botão à direita, no máximo 4 containers
// e o que não couber vai para outra página (select no 1º container).
// Mensagens públicas não são alteradas.
const { createHash } = require("crypto");
const { MessagePayload, MessageFlags } = require("discord.js");
const { styleTitles } = require("./titleStyle");
const { resetToMenu } = require("./resetMenu");
const { CARD_ID, SAVE_ROW_ID } = require("./saveNotice");

const CONFIG = /^(tcfg_|apar_|port_|autoroles_|pcfg_|chcfg_|clcfg_|sptcfg_|invcfg_|ausentes_|logs_|rmcfg_|bp_panel|bp_token|bp_home|tp_panel|tp_home|nukecfg_|bumpcfg_|pcall_|grl_|cat:|ar:|met:|fig:|emj:|msg:(?!deco:|pv:|r:))/;
const RELOAD = new Set(["1584704506061656104", "1576686116386381984", "1569724363954065498"]);
const MAX_CONTAINERS = 4;
const MAX_COMPONENTS = 40;
const MAX_TEXT = 3900;
const KEEP = 500;

const screens = new Map(); // token -> componentes originais
const lastPage = new Map(); // id da mensagem -> { title, page }
const remember = (map, key, value) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > KEEP) map.delete(map.keys().next().value);
};

const json = (c) => (typeof c?.toJSON === "function" ? c.toJSON() : c);
const sum = (list, fn) => list.reduce((total, item) => total + fn(item), 0);
// Collapsible (tipo 24) guarda os componentes dentro de items[].components, e eles contam no limite de 40
const kids = (c) => c.components ?? c.items?.flatMap((item) => item.components ?? []) ?? [];
const count = (c) => 1 + sum(kids(c), count) + (c.accessory ? 1 : 0);
const chars = (c) => (c.content?.length ?? 0) + sum(kids(c), chars);
const isConfig = (c) =>
  CONFIG.test(c.custom_id ?? "") || kids(c).some(isConfig) || (c.accessory ? isConfig(c.accessory) : false);
// Botão "Restaurar"/"Resetar" também usa o ícone de reload (ui/breadcrumb.js põe o ícone sozinho),
// mas NÃO é o botão Atualizar: sem esta checagem ele era apagado da tela e sobrava só o texto.
const RESTORE = /restaur|resetar|reset/i;
const isRestore = (b) => RESTORE.test(String(b.label ?? "")) || RESTORE.test(String(b.custom_id ?? ""));
const isReload = (b) =>
  b?.type === 2 && !b.custom_id?.startsWith("tcfg_s_") && !isRestore(b) && !/^(ar:home|met):refresh/.test(b.custom_id ?? "") && b.style !== 4 && (RELOAD.has(b.emoji?.id) || b.label === "Atualizar");

const iconOnly = (b) => {
  if (!b.emoji || !b.label || b.style === 3 || b.style === 4 || b.style === 5) return b;
  const { label, ...rest } = b;
  return rest;
};

// Uma linha de botões com texto vira uma seção por botão (texto à esquerda, botão à direita)
const toSections = (row) => {
  const buttons = row.components;
  const convert = buttons.every((b) => b.type === 2 && b.label && b.style < 3 && b.label !== "Cancelar");
  if (!convert) return [row];
  return buttons.map((b) => ({
    type: 9,
    components: [{ type: 10, content: `**${b.label}**` }],
    accessory: b.emoji ? iconOnly(b) : b,
  }));
};

// Título menor, sem dicas extras no cabeçalho e sem a linha "Estado"
const tidy = (content, isTitle) => {
  let lines = content.replace(/^## /, "### ").split("\n").filter((l) => !l.startsWith("-# Estado ·"));
  if (isTitle && lines[0].startsWith("### ")) lines = lines.slice(0, 3);
  return lines.join("\n");
};
// Todo botão de voltar é só texto, sem o emoji
const RETURN = "1585448038199988317";
const back = (node) => {
  if (node.type === 2 && node.emoji?.id === RETURN && node.emoji.name === "return") {
    const { emoji, ...button } = node;
    return { ...button, label: "Voltar" };
  }
  return {
    ...node,
    ...(node.components ? { components: node.components.map(back) } : {}),
    ...(node.accessory ? { accessory: back(node.accessory) } : {}),
  };
};

function clean(container, index) {
  const components = [];
  for (const child of container.components) {
    if (child.type === 1) {
      const buttons = child.components.filter((b) => !isReload(b));
      if (buttons.length) components.push(...toSections({ ...child, components: buttons }));
    } else if (child.type === 9) {
      if (isReload(child.accessory)) components.push(...child.components);
      else {
        const texts = child.components.map((t) => ({ ...t, content: tidy(t.content, index === 0) }));
        components.push({ ...child, components: texts, accessory: child.accessory.type === 2 ? iconOnly(child.accessory) : child.accessory });
      }
    } else if (child.type === 10) {
      components.push({ ...child, content: tidy(child.content, index === 0) });
    } else components.push(child);
  }
  return { ...container, components };
}

// Divide um container grande demais em partes que cabem numa página
function split(container, maxCount, maxText) {
  const parts = [];
  let current = [];
  const flush = () => {
    while (current[0]?.type === 14) current.shift();
    while (current[current.length - 1]?.type === 14) current.pop();
    if (current.length) parts.push({ ...container, components: current });
    current = [];
  };
  for (const child of container.components) {
    const fits = 1 + sum(current, count) + count(child) <= maxCount && sum(current, chars) + chars(child) <= maxText;
    if (!fits) flush();
    current.push(child);
  }
  flush();
  return parts;
}

const titleOf = (c) => {
  for (const child of c.components ?? []) {
    const line = child.type === 10 ? child.content : titleOf(child);
    if (line) return line.split("\n")[0].replace(/<a?:\w+:\d+>|[#*_`>]|^-\s/g, "").trim();
  }
  return "";
};

function restyle(components, messageId) {
  const list = components.map(json).map(back);
  if (!list.some(isConfig)) return list;

  const containers = list.filter((c) => c.type === 17).map((c, i) => clean(c, i));
  if (!containers.length) return components;
  const nav = list
    .filter((c) => c.type !== 17)
    .map((c) => (c.type === 1 ? { ...c, components: c.components.filter((b) => !isReload(b)) } : c))
    .filter((c) => c.type !== 1 || c.components.length);

  const [header, ...content] = containers;
  const maxCount = MAX_COMPONENTS - count(header) - sum(nav, count) - 2; // 2 = select de páginas
  const maxText = MAX_TEXT - chars(header) - sum(nav, chars);

  const pages = [[]];
  for (const part of content.flatMap((c) => split(c, maxCount, maxText))) {
    const page = pages[pages.length - 1];
    const full =
      page.length >= MAX_CONTAINERS - 1 || sum(page, count) + count(part) > maxCount || sum(page, chars) + chars(part) > maxText;
    if (full && page.length) pages.push([part]);
    else page.push(part);
  }
  if (pages.length === 1) return [header, ...pages[0], ...nav];

  const token = createHash("sha1").update(JSON.stringify(list)).digest("hex").slice(0, 20);
  remember(screens, token, list);
  const title = titleOf(header);
  const saved = lastPage.get(messageId);
  const current = saved?.title === title ? Math.min(saved.page, pages.length - 1) : 0;

  const select = {
    type: 1,
    components: [
      {
        type: 3,
        custom_id: `page:${token}`,
        placeholder: "Escolha a página...",
        options: pages.slice(0, 25).map((page, i) => ({
          label: `Página ${i + 1}`,
          description: titleOf(page[0]).slice(0, 100) || undefined,
          value: String(i),
          default: i === current,
        })),
      },
    ],
  };
  return [{ ...header, components: [...header.components, select] }, ...pages[current], ...nav];
}

// Nenhum botão azul ou vermelho: todos saem cinza. Roda por último para não mexer no layout acima.
function gray(node) {
  const c = json(node);
  if (!c || typeof c !== "object") return c;
  const out = { ...c };
  if (out.type === 2 && (out.style === 1 || out.style === 4)) out.style = 2;
  if (out.components) out.components = out.components.map(gray);
  if (out.items) out.items = out.items.map(gray);
  if (out.accessory) out.accessory = gray(out.accessory);
  return out;
}

// Troca de página (chamado pelo interactionCreate)
async function handlePage(interaction) {
  if (!interaction.customId?.startsWith("page:")) return false;
  const list = screens.get(interaction.customId.slice(5));
  if (!list) {
    await interaction.reply({ content: "Este painel expirou. Abra-o novamente.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const title = titleOf(clean(list.find((c) => c.type === 17), 0));
  remember(lastPage, interaction.message.id, { title, page: Number(interaction.values[0]) });
  await interaction.update({ components: list });
  return true;
}

const original = MessagePayload.prototype.resolveBody;
MessagePayload.prototype.resolveBody = function (...args) {
  if (!this.body && Array.isArray(this.options?.components)) {
    const messageId = this.target?.message?.id ?? this.target?.id;
    // O aviso "Salvo" fica sempre no topo e o botão de salvar sempre em último: os dois ficam fora do restilo
    const all = this.options.components.map(json);
    const card = all.filter((c) => c.id === CARD_ID);
    const save = all.filter((c) => c.id === SAVE_ROW_ID);
    const rest = all.filter((c) => c.id !== CARD_ID && c.id !== SAVE_ROW_ID);
    const styled = styleTitles(resetToMenu(restyle(rest, messageId))).map(json);
    const used = sum(styled, count) + sum(save, count);
    const fitted = card.filter((c) => used + count(c) <= MAX_COMPONENTS);
    const extra = used + sum(fitted, count) <= MAX_COMPONENTS ? save : [];
    this.options = { ...this.options, components: [...fitted, ...styled, ...extra].map(gray) };
  }
  return original.apply(this, args);
};

module.exports = { restyle, handlePage };
