const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  SectionBuilder,
  TextInputStyle,
} = require("discord.js");
const { addBackButton } = require("./backButton");
const { textLabel, modal } = require("./modalHelpers");
const { editorHeader, addEditorFooter, buildEditorHub, backRow, iconBtn, addColorPick } = require("./msgEditorKit");
const { COLORS } = require("../utils/msgBuilder/store");
const { DEFAULT_TEXTS } = require("../utils/roleManageDefaults");

// Painéis do menu: Moderação → Gerenciamento de cargos

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const clip = (value, max) => String(value ?? "").slice(0, max);
const btn = (id, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(clip(label, 80)).setStyle(style);

const MAX_RULES = 25;

// Emojis do próprio bot usados nos ícones do editor (mesmos do /mensagem e da Portaria)
const E = {
  pencil3: { name: "pencil3", id: "1581545257869377596" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  palette: { name: "palette", id: "1579377343821254716" },
  gear: { name: "settings2", id: "1579714999436185761" },
  touch: { name: "interaction", id: "1576686140130459881" },
};
const section = (content, accessory) => new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(accessory);

function ruleLine(rule) {
  if (!rule.blocked.length) return `<@&${rule.managerId}> — pode gerenciar **todos** os cargos`;
  return `<@&${rule.managerId}> — todos, **exceto**: ${rule.blocked.map((id) => `<@&${id}>`).join(" ")}`;
}

function thumbLabel(value) {
  if (!value) return "automática";
  if (value === "none") return "nenhuma";
  if (value === "server") return "ícone do servidor";
  return "link personalizado";
}

// ---------- Painel principal ----------

function buildRoleManageHome(guild, cfg, prefix, tab) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Gerenciamento de cargos"),
    text(`-# Define quem pode gerenciar quais cargos com o comando \`${prefix}groles\` e como o painel aparece.`),
    text(`-# Comando: **${cfg.enabled ? "ativado" : "desativado"}**${cfg.customRules ? "" : " · usando as regras padrão"}`)
  );

  const rulesText = cfg.rules.length
    ? cfg.rules.map(ruleLine).join("\n")
    : "Nenhuma regra: só o dono do servidor consegue usar o comando.";

  const rules = new ContainerBuilder().addTextDisplayComponents(
    text("**Quem gerencia quem**"),
    text(`-# Cada cargo abaixo pode gerenciar todos os cargos, menos os marcados como bloqueados. Quem tem vários cargos soma as permissões.`),
    text(rulesText)
  );

  if (cfg.rules.length) {
    rules.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("rmcfg_pick")
          .setPlaceholder("Editar a regra de um cargo")
          .addOptions(
            cfg.rules.slice(0, MAX_RULES).map((rule) => ({
              label: clip(guild.roles.cache.get(rule.managerId)?.name ?? "Cargo removido", 100),
              description: rule.blocked.length
                ? `Não gerencia ${rule.blocked.length} cargo(s)`
                : "Gerencia todos os cargos",
              value: rule.managerId,
            }))
          )
      )
    );
  }

  rules
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("rmcfg_addmgr")
          .setPlaceholder("Adicionar um cargo que pode gerenciar")
          .setMinValues(1)
          .setMaxValues(1)
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        btn("rmcfg_toggle", cfg.enabled ? "Desativar comando" : "Ativar comando", cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
        btn("rmcfg_reset_rules", "Restaurar regras padrão")
      )
    );

  // Aparência do painel: um atalho com ícone (abre o editor, no mesmo estilo do /mensagem) e o restaurar
  const look = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text("**Aparência do painel**\n-# Título, descrições, nome dos botões, cor, miniatura e rodapé."),
          text(
            `-# Cor: ${cfg.color === null ? "sem cor" : `\`#${cfg.color.toString(16).padStart(6, "0")}\``} · Miniatura: ${thumbLabel(cfg.thumbnail)} · Cargos por página: ${cfg.perPage}`
          )
        )
        .setButtonAccessory(iconBtn("rmcfg_edgo:home", E.palette))
    )
    .addTextDisplayComponents(text("-# Variáveis nos textos: `{executor}` `{target}` `{role}` `{server}`"))
    .addActionRowComponents(new ActionRowBuilder().addComponents(btn("rmcfg_reset_ui", "Restaurar aparência", ButtonStyle.Danger)));
  const onLook = tab === "painel";
  const tabs = new ContainerBuilder().addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId("rmcfg_tab")
        .setPlaceholder("Escolha uma seção")
        .addOptions(
          { label: "Regras", description: "Quem gerencia quais cargos.", value: "regras", default: !onLook },
          { label: "Avisos e aparência do painel", description: "Textos, cor e miniatura do painel e restaurar.", value: "painel", default: onLook },
          { label: "Editor · Painel de cargos", description: "Abre o editor: textos, botões e aparência.", value: "open:editor" }
        )
    )
  );
  const shown = onLook ? look : rules;
  addBackButton(shown, "back_moderacao");

  return [header, tabs, shown];
}


// ---------- Editor da aparência do painel (estilo /mensagem) ----------

// Partes do editor: seletor principal no topo, setas entre as partes e a prévia logo abaixo delas.
// IDs: rmcfg_edpart (seletor) · rmcfg_edgo:<parte> (setas) · rmcfg_edprev (prévia) · rmcfg_edit:<modal>:<parte>
const ED_PARTS = [
  { key: "home", label: "Resumo", desc: "Situação do painel" },
  { key: "texts", label: "Textos", desc: "Título, descrições, rodapé e avisos" },
  { key: "buttons", label: "Botões", desc: "Nome de cada botão do painel" },
  { key: "look", label: "Aparência", desc: "Cor, miniatura e cargos por página" },
];
const ED_KEYS = ED_PARTS.map((p) => p.key);

const short = (value, max = 70) => {
  const clean = String(value ?? "").replaceAll("`", "'").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};
// Mostra o texto atual; "(padrão)" quando o servidor ainda não mudou
const shown = (cfg, key, fallback = "Sem texto") => {
  const value = cfg.texts[key];
  const base = value ? `\`${short(value)}\`` : `\`${fallback}\``;
  return `${base}${value === DEFAULT_TEXTS[key] ? " (padrão)" : ""}`;
};

const hexOf = (color) => (color === null ? "sem cor" : `#${color.toString(16).padStart(6, "0").toUpperCase()}`);

// Tela inicial do editor: o Editor do /mensagem
function buildRoleManageEditorHome(cfg) {
  return buildEditorHub({
    name: "Painel de cargos",
    trail: ["Gerenciamento de cargos", "Painel de cargos"],
    layout: "Container",
    color: hexOf(cfg.color),
    image: Boolean(cfg.thumbnail),
    select: new StringSelectMenuBuilder().setCustomId("rmcfg_edpart").setPlaceholder("Escolha o que configurar").addOptions(ED_PARTS.map((p) => ({ label: p.label, description: p.desc, value: p.key, default: p.key === "home" }))),
    items: [
      { part: "text", sub: "Título, descrições, rodapé e avisos", id: "rmcfg_edgo:texts" },
      { part: "btns", sub: "Nome de cada botão do painel", id: "rmcfg_edgo:buttons" },
      { part: "look", sub: "Cor, miniatura e cargos por página", id: "rmcfg_edgo:look" },
    ],
    previewId: "rmcfg_edprev",
    previewHint: "Veja o painel como ele aparece, antes de usar.",
    backId: "rmcfg_home:painel",
  });
}

function buildRoleManageEditor(cfg, part = "home") {
  const current = ED_KEYS.includes(part) ? part : "home";
  if (current === "home") return buildRoleManageEditorHome(cfg);
  const at = ED_KEYS.indexOf(current);

  const head = editorHeader(
    `${ED_PARTS[at].label} · Painel de cargos`,
    new StringSelectMenuBuilder()
      .setCustomId("rmcfg_edpart")
      .setPlaceholder("Escolha a parte do painel para editar")
      .addOptions(ED_PARTS.map((p) => ({ label: p.label, description: p.desc, value: p.key, default: p.key === current }))),
  );

  const body = [];
  let last;
  let info;

  if (current === "texts") {
    const atual = new ContainerBuilder()
      .addTextDisplayComponents(
        text(
          [
            "### Texto atual",
            `**Título:** ${shown(cfg, "title")}`,
            `**Próprios cargos:** ${shown(cfg, "descSelf")}`,
            `**Cargos de outra pessoa:** ${shown(cfg, "descOther")}`,
            `**Cargo marcado:** ${shown(cfg, "descRole")}`,
            `**Select de pessoas:** ${shown(cfg, "placeholder")}`,
          ].join("\n")
        )
      )
      .addActionRowComponents(new ActionRowBuilder().addComponents(btn("rmcfg_edit:texts:texts", "Editar texto", ButtonStyle.Primary)));

    last = new ContainerBuilder()
      .addSectionComponents(
        section(
          [
            "**Rodapé e avisos**",
            `-# Rodapé: ${shown(cfg, "footer", "Sem rodapé")}`,
            `-# Lista vazia: ${shown(cfg, "emptyList")}`,
            `-# Botão do cargo: ${shown(cfg, "detail")}`,
          ].join("\n"),
          iconBtn("rmcfg_edit:extra:texts", E.pencil3)
        )
      )
      .addTextDisplayComponents(text("-# Variáveis nos textos: `{executor}` `{target}` `{role}` `{server}`. Markdown do Discord funciona normalmente."));
    body.push(atual);
    info = "Título, descrições, rodapé e avisos";
  }

  if (current === "buttons") {
    const principais = new ContainerBuilder().addSectionComponents(
      section(
        [
          "**Botões principais**",
          `-# Remover: ${shown(cfg, "remove")}  ·  Adicionar: ${shown(cfg, "add")}`,
          `-# Sem permissão: ${shown(cfg, "noPerm")}  ·  Acima do bot: ${shown(cfg, "noBot")}`,
          `-# Removíveis: ${shown(cfg, "removable")}`,
        ].join("\n"),
        iconBtn("rmcfg_edit:btn1:buttons", E.touch)
      )
    );
    last = new ContainerBuilder().addSectionComponents(
      section(
        [
          "**Navegação e busca**",
          `-# Adicionáveis: ${shown(cfg, "addable")}  ·  Buscar: ${shown(cfg, "search")}`,
          `-# Voltar: ${shown(cfg, "back")}  ·  Avançar: ${shown(cfg, "next")}`,
          `-# Ver quem tem: ${shown(cfg, "holders")}`,
        ].join("\n"),
        iconBtn("rmcfg_edit:btn2:buttons", E.touch)
      )
    );
    body.push(principais);
    info = "Nome de cada botão do painel";
  }

  if (current === "look") {
    const visual = new ContainerBuilder();
    addColorPick(visual, {
      selectId: "rmcfg_colorpick",
      options: [
        { label: "Sem cor", value: "none", default: cfg.color === null },
        ...Object.entries(COLORS).map(([value, c]) => ({ label: c.label, value, default: cfg.color === c.value })),
      ],
      label: cfg.color === null ? "sem cor" : (Object.values(COLORS).find((c) => c.value === cfg.color)?.label.toLowerCase() ?? hexOf(cfg.color)),
      hint: "Aparece na lateral do painel.",
      hexId: "rmcfg_edit:color:look",
      hex: cfg.color === null ? null : hexOf(cfg.color),
    });
    visual
      .addSectionComponents(
        section(`**Miniatura**  \`${thumbLabel(cfg.thumbnail)}\`\n-# Imagem pequena ao lado do título.`, iconBtn("rmcfg_edit:thumb:look", E.gallery))
      );
    last = new ContainerBuilder().addSectionComponents(
      section(`**Cargos por página**  \`${cfg.perPage}\`\n-# Quantos cargos aparecem em cada página (3 a 5).`, iconBtn("rmcfg_perpage:look", E.gear))
    );
    body.push(visual);
    info = `${hexOf(cfg.color)} · miniatura ${thumbLabel(cfg.thumbnail)}`;
  }

  addEditorFooter(last, {
    left: { id: `rmcfg_edgo:${ED_KEYS[at - 1] ?? current}`, disabled: at <= 0 },
    right: { id: `rmcfg_edgo:${ED_KEYS[at + 1] ?? current}`, disabled: at >= ED_KEYS.length - 1 },
    preview: { id: "rmcfg_edprev" },
    info: `Painel de cargos  ·  ${info}`,
    title: "Prévia do painel",
    hint: "Veja o painel como ele aparece, antes de usar.",
  });
  body.push(last);

  return [head, ...body, backRow("rmcfg_edgo:home")];
}

// ---------- Editor da regra de um cargo ----------

function buildRuleEditor(guild, rule) {
  const blocked = rule.blocked.filter((id) => guild.roles.cache.has(id)).slice(0, 25);

  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Regra de cargo"),
    text(`**Cargo:** <@&${rule.managerId}>`),
    text(
      blocked.length
        ? `-# Pode gerenciar todos os cargos, **exceto**: ${blocked.map((id) => `<@&${id}>`).join(" ")}`
        : "-# Pode gerenciar **todos** os cargos do servidor."
    )
  );

  const select = new RoleSelectMenuBuilder()
    .setCustomId(`rmcfg_blocked:${rule.managerId}`)
    .setPlaceholder("Cargos que ele NÃO pode gerenciar")
    .setMinValues(0)
    .setMaxValues(25);
  if (blocked.length) select.setDefaultRoles(...blocked);

  const body = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Cargos bloqueados**"),
      text("-# Quem tem este cargo vê \"Sem permissão\" (desativado) nos cargos escolhidos aqui. Até 25 cargos.")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(select))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        btn(`rmcfg_clearblocked:${rule.managerId}`, "Liberar todos os cargos"),
        btn(`rmcfg_delrule:${rule.managerId}`, "Remover regra", ButtonStyle.Danger),
        btn("rmcfg_home", "Voltar")
      )
    );

  return [header, body];
}

// ---------- Modais de aparência ----------

const SHORT = TextInputStyle.Short;
const PARAGRAPH = TextInputStyle.Paragraph;
const VARS = "Variáveis: {executor} {target} {role} {server}";

// Campos de cada modal: [chave, rótulo, tamanho máximo, estilo, descrição]
const MODAL_FIELDS = {
  texts: {
    title: "Textos do painel",
    fields: [
      ["title", "Título", 100, SHORT],
      ["descSelf", "Descrição (próprios cargos)", 300, PARAGRAPH, VARS],
      ["descOther", "Descrição (cargos de outra pessoa)", 300, PARAGRAPH, VARS],
      ["descRole", "Descrição (cargo marcado)", 300, PARAGRAPH, VARS],
      ["placeholder", "Texto do select de pessoas", 150, SHORT],
    ],
  },
  btn1: {
    title: "Botões (1/2)",
    fields: [
      ["remove", "Botão Remover", 80, SHORT],
      ["add", "Botão Adicionar", 80, SHORT],
      ["noPerm", "Quando não tem permissão", 80, SHORT, "Aparece no botão desativado."],
      ["noBot", "Quando o cargo está acima do bot", 80, SHORT, "Aparece no botão desativado."],
      ["removable", "Botão Removíveis", 80, SHORT],
    ],
  },
  btn2: {
    title: "Botões (2/2)",
    fields: [
      ["addable", "Botão Adicionáveis", 80, SHORT],
      ["search", "Botão Buscar", 80, SHORT],
      ["back", "Botão Voltar", 80, SHORT],
      ["next", "Botão Avançar", 80, SHORT],
      ["holders", "Botão para ver quem tem o cargo", 80, SHORT],
    ],
  },
  extra: {
    title: "Rodapé e avisos",
    fields: [
      ["footer", "Rodapé", 300, PARAGRAPH, `${VARS}. Vazio = sem rodapé.`],
      ["emptyList", "Texto quando a lista está vazia", 200, SHORT],
      ["detail", "Botão para voltar ao cargo", 80, SHORT, "Aparece na tela de quem tem o cargo."],
    ],
  },
};

// part (opcional): o modal volta para essa parte do editor ao salvar; sem ela, volta para o painel principal
const withPart = (id, part) => (part ? `${id}:${part}` : id);

function buildTextsModal(kind, cfg, part) {
  const def = MODAL_FIELDS[kind];
  return modal(
    withPart(`rmcfg_modal:${kind}`, part),
    def.title,
    ...def.fields.map(([id, label, max, style, description]) =>
      textLabel({
        id,
        label,
        description: description ?? "Deixe vazio para voltar ao padrão.",
        style,
        max,
        required: false,
        value: cfg.texts[id] || undefined,
      })
    )
  );
}

const colorNowOf = (cfg) => (cfg.color === null ? undefined : `#${cfg.color.toString(16).padStart(6, "0")}`);
const thumbNowOf = (cfg) => (cfg.thumbnail && cfg.thumbnail !== "none" && cfg.thumbnail !== "server" ? cfg.thumbnail : undefined);

function buildColorModal(cfg, part) {
  return modal(
    withPart("rmcfg_modal:color", part),
    "Cor do painel",
    textLabel({
      id: "color",
      label: "Cor do painel",
      description: "Ex.: #5865F2. Vazio = sem cor.",
      max: 7,
      required: false,
      value: colorNowOf(cfg),
    })
  );
}

function buildThumbModal(cfg, part) {
  return modal(
    withPart("rmcfg_modal:thumb", part),
    "Miniatura do painel",
    textLabel({
      id: "thumbnail",
      label: "Miniatura",
      description: "Vazio = automática (avatar/ícone). Ou: nenhuma, servidor, ou um link de imagem.",
      max: 300,
      required: false,
      value: thumbNowOf(cfg),
    })
  );
}

// Modal antigo (cor, miniatura e rodapé juntos): continua aceito para painéis já abertos
function buildOtherModal(cfg) {
  const colorNow = colorNowOf(cfg);
  return modal(
    "rmcfg_modal:other",
    "Cor, miniatura e rodapé",
    textLabel({
      id: "color",
      label: "Cor do painel",
      description: "Ex.: #5865F2. Vazio = sem cor.",
      max: 7,
      required: false,
      value: colorNow,
    }),
    textLabel({
      id: "thumbnail",
      label: "Miniatura",
      description: "Vazio = automática (avatar/ícone). Ou: nenhuma, servidor, ou um link de imagem.",
      max: 300,
      required: false,
      value: cfg.thumbnail && cfg.thumbnail !== "none" && cfg.thumbnail !== "server" ? cfg.thumbnail : undefined,
    }),
    textLabel({
      id: "footer",
      label: "Rodapé",
      description: `${VARS}. Vazio = sem rodapé.`,
      style: PARAGRAPH,
      max: 300,
      required: false,
      value: cfg.texts.footer || undefined,
    }),
    textLabel({
      id: "emptyList",
      label: "Texto quando a lista está vazia",
      description: "Deixe vazio para voltar ao padrão.",
      max: 200,
      required: false,
      value: cfg.texts.emptyList || undefined,
    }),
    textLabel({
      id: "detail",
      label: "Botão para voltar ao cargo",
      description: "Aparece na tela de quem tem o cargo.",
      max: 80,
      required: false,
      value: cfg.texts.detail || undefined,
    })
  );
}

module.exports = {
  buildRoleManageHome,
  buildRoleManageEditor,
  ED_KEYS,
  buildRuleEditor,
  buildTextsModal,
  buildColorModal,
  buildThumbModal,
  buildOtherModal,
  MODAL_FIELDS,
  MAX_RULES,
};
