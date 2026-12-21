const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require("discord.js");
const { permissionNames } = require("../utils/helpRegistry");
const { addCollapsible } = require("../utils/collapsible");
const { modal, textLabel } = require("./modalHelpers");

// /help — estilo "central de ajuda": categorias com seta que expande, tela de detalhe do comando e pesquisa.
// Sem imagens. A lista é sempre montada a partir do client.commands (utils/helpRegistry.js).

const EMOJI_PREV = { name: "return2", id: "1584709488798076928" };

const SELECT_LIMIT = 25; // máximo de opções de um select do Discord
const MAX_ITEMS = 10; // máximo de itens de um Collapsible
const ORIGIN_SEARCH = "~"; // origem "veio da pesquisa" nos customIds

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const code = (value) => `\`${String(value ?? "—").replaceAll("`", "'")}\``;
const cut = (value, max) => {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Descrição curta de cada categoria (as novas usam o texto padrão)
const CATEGORY_INFO = {
  moderacao: "Cuidar do chat e das pessoas",
  comunidade: "Interação e vida do servidor",
  configuracao: "Ajustes do bot no servidor",
  sistemas: "Sistemas automáticos do servidor",
  utilidades: "Informações e coisinhas do dia a dia",
  outros: "Demais comandos do bot",
};
const DEFAULT_INFO = "Comandos desta categoria";

// "/ban" quando tem slash, senão "n!nome"
function displayName(entry, prefix) {
  return entry.hasSlash ? `/${entry.slashName}` : `${prefix}${entry.prefixName}`;
}

function whoCanUse(entry) {
  const parts = [];
  if (entry.staffOnly) parts.push("Equipe do servidor");
  const perms = permissionNames(entry.permission);
  if (perms.length) parts.push(perms.join(", "));
  return parts.length ? parts.join(" · ") : "Todo mundo";
}

// ---------- select de comandos ----------

function commandSelect(entries, customId, prefix) {
  return new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder("Selecione um comando para ver mais")
    .addOptions(
      entries.map((entry) => ({
        label: cut(displayName(entry, prefix), 100),
        description: cut(entry.description || "Sem descrição.", 100) || "Sem descrição.",
        value: entry.key,
      }))
    );
}

// Cada categoria vira um item do Collapsible; se tiver mais de 25 comandos, vira mais de um select
function categoryItems(groups, prefix) {
  const maxChunks = groups.length > 6 ? 1 : 2;
  return groups.map((group) => {
    const rows = [];
    for (let i = 0; i < Math.min(group.entries.length, SELECT_LIMIT * maxChunks); i += SELECT_LIMIT) {
      const chunk = group.entries.slice(i, i + SELECT_LIMIT);
      rows.push(
        new ActionRowBuilder().addComponents(commandSelect(chunk, `help:cmd:${group.slug}:${i / SELECT_LIMIT}`, prefix))
      );
    }
    return {
      label: cut(group.name, 100),
      description: `${CATEGORY_INFO[group.slug] ?? DEFAULT_INFO} · ${plural(group.entries.length, "comando", "comandos")}`,
      components: rows,
    };
  });
}

// Agrupa os comandos por categoria. O Collapsible aceita no máximo 10 itens: o que passar disso vai para "Outras categorias".
function buildGroups(commands, categories) {
  let groups = categories
    .map((c) => ({ slug: c.slug, name: c.name, entries: commands.filter((cmd) => cmd.categorySlug === c.slug) }))
    .filter((g) => g.entries.length);
  if (groups.length > MAX_ITEMS) {
    const rest = groups.slice(MAX_ITEMS - 1);
    groups = [
      ...groups.slice(0, MAX_ITEMS - 1),
      { slug: "mais", name: "Outras categorias", entries: rest.flatMap((g) => g.entries) },
    ];
  }
  return groups;
}

// ---------- tela inicial ----------

// open: slug da categoria que fica aberta (ao voltar de um comando)
function buildHome({ prefix, commands, categories, open = null }) {
  const container = new ContainerBuilder();
  container.addTextDisplayComponents(
    text(
      `## Ajuda\n-# Painel › **Ajuda**\n- **${commands.length}** ${commands.length === 1 ? "comando" : "comandos"}\n  - Prefixo ${code(prefix)}`
    )
  );

  const groups = buildGroups(commands, categories);
  if (groups.length) {
    const items = categoryItems(groups, prefix);
    items.forEach((item, i) => {
      if (groups[i].slug === open) item.expanded = true;
    });
    addCollapsible(container, items);
  } else {
    container.addTextDisplayComponents(text("-# Não há comandos disponíveis para você."));
  }

  container.addSeparatorComponents(new SeparatorBuilder());
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text("**Pesquisar**\n-# Pelo nome, apelido ou descrição"))
      .setButtonAccessory(
        new ButtonBuilder().setCustomId("help:search").setLabel("Pesquisar").setStyle(ButtonStyle.Secondary)
      )
  );
  return [container];
}

// ---------- tela de um comando ----------

function usageLines(entry, prefix) {
  const rows = [];
  if (entry.hasSlash) {
    const args = entry.options.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`));
    const sub = entry.subs.length ? ["<subcomando>"] : [];
    rows.push(`**Com barra** · ${code(`/${[entry.slashName, ...args, ...sub].join(" ")}`)}`);
  }
  if (entry.hasPrefix) rows.push(`**Pelo chat** · ${code(prefix + entry.usage)}`);
  if (entry.aliases.length) rows.push(`**Outros nomes** · ${entry.aliases.map((a) => code(prefix + a)).join(", ")}`);
  return rows.map((row, i) => (i === 0 ? `- ${row}` : `  - ${row}`)).join("\n");
}

function fillLines(entry) {
  return entry.options
    .map((o) => `- ${code(o.name)} · ${cut(o.description || o.type, 120)}${o.required ? "" : " *(opcional)*"}`)
    .join("\n");
}

function subLines(entry) {
  return entry.subs
    .map((sub) => {
      const args = sub.options.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`)).join(" ");
      return `- ${code(`/${entry.slashName} ${sub.path}${args ? ` ${args}` : ""}`)} · ${cut(sub.description, 100)}`;
    })
    .join("\n");
}

// from: slug da categoria de onde a pessoa veio, ou "~" se veio da pesquisa
function buildDetail({ prefix, entry, categories, from = null }) {
  const name = displayName(entry, prefix);
  const origin =
    from === ORIGIN_SEARCH ? "Pesquisar" : (categories.find((c) => c.slug === (from ?? entry.categorySlug))?.name ?? entry.category);

  const container = new ContainerBuilder();
  container.addTextDisplayComponents(
    text(
      `## ${name}\n-# Painel › Ajuda › ${origin} › **${name}**\n- ${cut(entry.description, 300)}\n  - **Quem pode** · ${whoCanUse(entry)}`
    )
  );

  const items = [
    { label: "Como usar", expanded: true, components: [text(usageLines(entry, prefix).slice(0, 1000))] },
  ];
  if (entry.options.length) {
    items.push({
      label: "O que preencher",
      description: plural(entry.options.length, "campo", "campos"),
      components: [text(fillLines(entry).slice(0, 1200))],
    });
  }
  if (entry.subs.length) {
    items.push({
      label: "Subcomandos",
      description: plural(entry.subs.length, "subcomando", "subcomandos"),
      components: [text(subLines(entry).slice(0, 1200))],
    });
  }
  addCollapsible(container, items);

  const back = new ButtonBuilder()
    .setCustomId(`help:home:${from && from !== ORIGIN_SEARCH ? from : entry.categorySlug}`)
    .setLabel("Voltar")
    .setEmoji(EMOJI_PREV)
    .setStyle(ButtonStyle.Secondary);
  const search = new ButtonBuilder().setCustomId("help:search").setLabel("Pesquisar").setStyle(ButtonStyle.Secondary);
  return [container, new ActionRowBuilder().addComponents(back, search)];
}

// ---------- pesquisa ----------

const norm = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

// Procura pelo nome (slash e prefixo), apelidos, categoria e descrição. Todas as palavras precisam aparecer.
function searchCommands(commands, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const scored = [];
  for (const entry of commands) {
    const names = [entry.slashName, entry.prefixName, ...entry.aliases].filter(Boolean).map(norm);
    const category = norm(entry.category);
    const description = norm(entry.description);
    let total = 0;
    let ok = true;
    for (const word of words) {
      let score = 0;
      if (names.includes(word)) score = 100;
      else if (names.some((n) => n.startsWith(word))) score = 60;
      else if (names.some((n) => n.includes(word))) score = 40;
      else if (category.includes(word)) score = 15;
      else if (description.includes(word)) score = 10;
      if (!score) {
        ok = false;
        break;
      }
      total += score;
    }
    if (ok) scored.push({ entry, total });
  }
  return scored
    .sort((a, b) => b.total - a.total || a.entry.key.localeCompare(b.entry.key, "pt-BR"))
    .map((s) => s.entry);
}

function buildSearchModal() {
  return modal(
    "help:q",
    "Pesquisar comando",
    textLabel({
      id: "query",
      label: "O que você procura?",
      description: "Nome, apelido ou descrição do comando.",
      max: 60,
      min: 2,
      required: true,
      placeholder: "Ex: ban, limpar, sorteio...",
    })
  );
}

function buildSearchResults({ prefix, commands, query }) {
  const shown = cut(String(query).replaceAll("`", "'"), 60);
  const results = searchCommands(commands, query);

  const container = new ContainerBuilder();
  if (!results.length) {
    container.addTextDisplayComponents(
      text(`## Pesquisar\n-# Painel › Ajuda › **Pesquisar**\n- Nenhum resultado para ${code(shown)}`),
      text("-# Tente outra palavra ou só o começo do nome do comando.")
    );
  } else {
    container.addTextDisplayComponents(
      text(
        `## Pesquisar\n-# Painel › Ajuda › **Pesquisar**\n- **${results.length}** ${results.length === 1 ? "resultado" : "resultados"} para ${code(shown)}${
          results.length > SELECT_LIMIT ? `\n  - Mostrando os ${SELECT_LIMIT} mais parecidos` : ""
        }`
      )
    );
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(commandSelect(results.slice(0, SELECT_LIMIT), `help:cmd:${ORIGIN_SEARCH}:0`, prefix))
    );
  }

  const back = new ButtonBuilder()
    .setCustomId("help:home:")
    .setLabel("Voltar")
    .setEmoji(EMOJI_PREV)
    .setStyle(ButtonStyle.Secondary);
  const again = new ButtonBuilder().setCustomId("help:search").setLabel("Pesquisar").setStyle(ButtonStyle.Secondary);
  return [container, new ActionRowBuilder().addComponents(back, again)];
}

module.exports = { buildHome, buildDetail, buildSearchModal, buildSearchResults, searchCommands, ORIGIN_SEARCH };
