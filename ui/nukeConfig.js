const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  ChannelType,
  TextInputStyle,
  SectionBuilder,
} = require("discord.js");
const { stateBtn } = require("./stateBtn");
const { addBackButton } = require("./backButton");
const { editorHeader, partSelectMenu, partHead, buildEditorHub, textBox, imageBox, thumbBox, addColorPick, addPartNav, addFormatSelect, iconBtn, EMOJI, backRow } = require("./msgEditorKit");
const { COLORS } = require("../utils/msgBuilder/store");
const { group, addSetting, addSpreadRows, stateTag, tabsGroup } = require("./quickRows");
const { addCollapsible } = require("../utils/collapsible");
const { textLabel, uploadLabel, modal } = require("./modalHelpers");
const { MODE_LABEL, MODE_SHORT, VARIABLES, TOKENS, DEFAULTS } = require("../utils/nuke/defaults");
const { parseColor, isUrl } = require("../utils/nuke/render");

// Painéis do menu: Moderação → Comando nnuke

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const btn = (id, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const yesNo = (value) => (value ? "Sim" : "Não");
const clip = (value, max) => {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const code = (value) => `\`${String(value ?? "").replaceAll("`", "'")}\``;

const ACCESS_LABEL = {
  staff: "Equipe do servidor + cargos e pessoas extras",
  roles: "Somente os cargos e pessoas escolhidos",
  admin: "Somente administradores + pessoas escolhidas",
};
const ACCESS_SHORT = { staff: "Equipe", roles: "Só cargos escolhidos", admin: "Só administradores" };
const NEXT_ACCESS = { staff: "roles", roles: "staff", admin: "staff" };

const mentionRoles = (list) => (list.length ? list.map((id) => `<@&${id}>`).join(" ") : "`Nenhum`");
const mentionUsers = (list) => (list.length ? list.map((id) => `<@${id}>`).join(" ") : "`Ninguém`");
const mentionChannels = (list) => (list.length ? list.map((id) => `<#${id}>`).join(" ") : "`Nenhum`");

function thumbLabel(value) {
  if (value === "avatar") return "foto de quem usou";
  if (value === "server") return "ícone do servidor";
  if (value === "upload") return "imagem enviada";
  if (isUrl(value)) return "link personalizado";
  return "nenhuma";
}

// ---------- Mensagem ----------

// Editor da mensagem no padrão do /mensagem (ui/msgEditorKit.js): tela inicial "Editor" e as partes
// Texto, Mídia e Aparência. A parte aberta fica em memória (por servidor).
const FORMAT_OPTIONS = [
  { value: "container", label: MODE_SHORT.container, desc: "Caixa com cor lateral, miniatura e separadores" },
  { value: "embed", label: MODE_SHORT.embed, desc: "Embed clássico do Discord, com cor, texto e imagem" },
  { value: "text", label: MODE_SHORT.text, desc: "Mensagem comum, só texto" },
];

const PART_ORDER = ["text", "media", "look"];
const MSG_PARTS = ["home", ...PART_ORDER];
const openParts = new Map();
const getNukePart = (guildId) => openParts.get(guildId) ?? "home";
function setNukePart(guildId, part) {
  const key = MSG_PARTS.includes(part) ? part : "home";
  openParts.set(guildId, key);
  return key;
}

// Cores prontas do select (as mesmas do /mensagem), guardadas como #RRGGBB
const PRESET_HEX = Object.fromEntries(Object.entries(COLORS).map(([key, c]) => [key, `#${c.value.toString(16).padStart(6, "0").toUpperCase()}`]));
const presetKeyOf = (color) => Object.entries(PRESET_HEX).find(([, hex]) => hex === String(color ?? "").toUpperCase())?.[0] ?? null;

// ---------- Telas no estilo dos painéis de ticket ----------
const E = {
  edit: { name: "pencil3", id: "1581545257869377596" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  brush: { name: "palette", id: "1579377343821254716" },
  gear: { name: "settings2", id: "1579714999436185761" },
  lupa: { name: "lupa", id: "1576686122501808438" },
};
const { crumbLine } = require("./breadcrumb");
const box = () => new ContainerBuilder();
const sep = () => new SeparatorBuilder();
const inRow = (component) => new ActionRowBuilder().addComponents(component);
const crumb = (...trail) => crumbLine(["Moderação", "nnuke", ...trail]);
const nav = (id) => inRow(btn(id, "Voltar"));
const section = (title, hint, button) =>
  new SectionBuilder().addTextDisplayComponents(text(`**${title}**\n-# ${hint}`)).setButtonAccessory(button);
const open = (id, emoji) => new ButtonBuilder().setCustomId(id).setStyle(ButtonStyle.Secondary).setEmoji(emoji);
const toggle = (id, on) => iconBtn(id, on ? EMOJI.on : EMOJI.off);

const TABS = [
  ["geral", "Visão geral", "Estado e gerenciamento"],
  ["acesso", "Acesso", "Quem pode usar o comando"],
  ["canais", "Canais", "Permitidos e protegidos"],
  ["depois", "Comportamento", "Durante e depois do nuke"],
  ["open:msg", "Mensagem", "Aviso enviado no canal novo"],
];

// opts.expanded: abre a seta de "Comportamento" (usado ao reabrir a tela depois de clicar numa chave)
function buildNukeHome(guild, cfg, tab, opts = {}) {
  const current = TABS.some(([key]) => key === tab) && tab !== "open:msg" ? tab : "geral";
  const name = TABS.find(([key]) => key === current)[1];
  const select = new StringSelectMenuBuilder()
    .setCustomId("nukecfg_tab")
    .setPlaceholder("Escolha o que configurar")
    .addOptions(TABS.map(([value, label, description]) => ({ value, label, description, default: value === current })));
  const header = box()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`### Comando nnuke\n${crumb(name)}`))
        .setButtonAccessory(toggle("nukecfg_toggle", cfg.enabled))
    )
    .addSeparatorComponents(sep())
    .addActionRowComponents(inRow(select));

  const body = box();
  const title = (value, hint) => body.addTextDisplayComponents(text(`### ${value}${hint ? `\n-# ${hint}` : ""}`));

  if (current === "geral") {
    title("Visão geral", `Comando ${cfg.enabled ? "ativado" : "desativado"} · ${cfg.access === "staff" ? "cargos da moderação liberados" : "só escolhidos e administradores"}.`);
    body.addSectionComponents(
      section("Restaurar padrão", "Volta todas as configurações do nnuke.", btn("nukecfg_reset", "Restaurar", ButtonStyle.Danger))
    );
  }
  if (current === "acesso") {
    title("Quem pode usar", "Administradores sempre podem.");
    body
      .addSectionComponents(section("Cargos da moderação", `${cfg.access === "staff" ? "Liberados" : "Não liberados"}.`, toggle("nukecfg_access", cfg.access === "staff")))
      .addSeparatorComponents(sep())
      .addTextDisplayComponents(text("**Cargos permitidos**"))
      .addActionRowComponents(roleSelect("nukecfg_roles", "Selecione os cargos...", guild, cfg.roles))
      .addTextDisplayComponents(text("**Pessoas permitidas**"))
      .addActionRowComponents(userSelect("nukecfg_users", "Selecione as pessoas...", cfg.users))
      .addTextDisplayComponents(text("**Cargos bloqueados**\n-# O bloqueio vale mais que as permissões acima."))
      .addActionRowComponents(roleSelect("nukecfg_blockedroles", "Selecione os cargos...", guild, cfg.blockedRoles));
  }
  if (current === "canais") {
    title("Canais", "Onde o comando pode recriar canais.");
    body
      .addTextDisplayComponents(text("**Canais permitidos**\n-# Vazio libera todos."))
      .addActionRowComponents(channelSelect("nukecfg_allowedch", "Selecione os canais...", guild, cfg.allowedChannels))
      .addTextDisplayComponents(text("**Canais protegidos**\n-# Nunca são recriados."))
      .addActionRowComponents(channelSelect("nukecfg_protectedch", "Selecione os canais...", guild, cfg.protectedChannels));
  }
  if (current === "depois") {
    // Seta que expande: as chaves só aparecem ao abrir (o título e a descrição ficam na seta)
    addCollapsible(body, [
      {
        label: "Comportamento",
        description: "Durante e depois do nuke.",
        expanded: Boolean(opts.expanded),
        components: [
          section("Log", "Registra o uso do comando.", toggle("nukecfg_log", cfg.sendLog)),
          section("Atualizar IDs", "Troca o ID do canal nas configurações do bot.", toggle("nukecfg_migrate", cfg.migrate)),
          section("Fixar aviso", "Fixa a mensagem no canal novo.", toggle("nukecfg_pin", cfg.pin)),
          section("Notificar", "Menciona quem usou o comando.", toggle("nukecfg_ping", cfg.pingExecutor)),
          section("Tempos", `Espera ${cfg.cooldown}s · apagar aviso ${cfg.autoDeleteSeconds ? `${cfg.autoDeleteSeconds}s` : "nunca"}.`, open("nukecfg_edit", E.gear)),
        ],
      },
    ]);
  }
  return [header, body, nav("back_moderacao")];
}

const buildNukeRoles = (guild, cfg) => buildNukeHome(guild, cfg, "acesso");
const buildNukeChannels = (guild, cfg) => buildNukeHome(guild, cfg, "canais");

// Editor da mensagem: tudo num único container
function buildNukeMessagePanel(guild, cfg) {
  const color = cfg.color && parseColor(cfg.color) !== null ? String(cfg.color).toUpperCase() : "sem cor";
  const hasImage = isUrl(cfg.image) || (cfg.thumbnail && cfg.thumbnail !== "none");
  const head = box()
    .addTextDisplayComponents(text(`### Mensagem do nnuke · Editor\n${crumb("Mensagem", "Editor")}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text(`Formato · **${MODE_SHORT[cfg.mode]}** · Cor · **${color}** · Imagem · **${hasImage ? "sim" : "não"}**`));
  const format = new StringSelectMenuBuilder()
    .setCustomId("nukecfg_format")
    .setPlaceholder("Formato da mensagem...")
    .addOptions(FORMAT_OPTIONS.map((o) => ({ value: o.value, label: o.label, description: o.desc, default: o.value === cfg.mode })));
  const body = box()
    .addTextDisplayComponents(text("### Editar mensagem\n-# Escolha o que quer mudar."))
    .addSeparatorComponents(sep())
    .addActionRowComponents(inRow(format))
    .addSeparatorComponents(sep())
    .addSectionComponents(section("Conteúdo", "Texto configurado", open("nukecfg_text", E.edit)));
  if (cfg.mode !== "text") {
    body.addSectionComponents(
      section("Mídia", hasImage ? "Imagem configurada" : "Sem imagem", open("nukecfg_media", E.gallery)),
      section("Aparência", color, open("nukecfg_color", E.brush))
    );
  }
  if (cfg.mode === "embed") body.addSectionComponents(section("Horário no rodapé", "Mostra a hora de envio.", toggle("nukecfg_stamp", cfg.embedTimestamp)));
  body
    .addSeparatorComponents(sep())
    .addSectionComponents(
      section("Variáveis", "Veja o que pode usar no texto.", open("nukecfg_vars", E.gear)),
      section("Prévia completa", "Confira antes de usar.", open("nukecfg_preview", E.lupa)),
      section("Restaurar mensagem", "Volta ao texto e visual padrão.", btn("nukecfg_resetmsg", "Restaurar", ButtonStyle.Danger))
    );
  return [head, body, nav("nukecfg_home")];
}

function buildNukeMessageReset() {
  return [
    box().addTextDisplayComponents(text(`### Restaurar mensagem\n${crumb("Mensagem", "Restaurar")}`)),
    box()
      .addTextDisplayComponents(text("### Tem certeza?\n-# Texto, imagens, cor e formato voltam ao padrão."))
      .addActionRowComponents(inRow(btn("nukecfg_resetmsg_ok", "Restaurar tudo", ButtonStyle.Danger))),
    nav("nukecfg_go:home"),
  ];
}

// ---------- Variáveis (resposta só para quem pediu) ----------

function buildNukeVariables() {
  return [
    new ContainerBuilder().addTextDisplayComponents(
      text("### Variáveis do nnuke"),
      text(`**Variáveis**\n${VARIABLES.map(([name, desc]) => `${code(name)} — ${desc}`).join("\n")}`),
    ),
  ];
}

// ---------- Cargos e pessoas ----------

function roleSelect(customId, placeholder, guild, selected) {
  const select = new RoleSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25);
  const defaults = selected.filter((id) => guild.roles.cache.has(id)).slice(0, 25);
  if (defaults.length) select.setDefaultRoles(...defaults);
  return new ActionRowBuilder().addComponents(select);
}

function userSelect(customId, placeholder, selected) {
  const select = new UserSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25);
  const defaults = selected.slice(0, 25);
  if (defaults.length) select.setDefaultUsers(...defaults);
  return new ActionRowBuilder().addComponents(select);
}

// ---------- Canais ----------

function channelSelect(customId, placeholder, guild, selected) {
  const select = new ChannelSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(25);
  const defaults = selected.filter((id) => guild.channels.cache.has(id)).slice(0, 25);
  if (defaults.length) select.setDefaultChannels(...defaults);
  return new ActionRowBuilder().addComponents(select);
}

// ---------- Modais ----------

function buildValuesModal(cfg) {
  return modal(
    "nukecfg_modal:values",
    "Tempos do nnuke",
    textLabel({
      id: "cooldown",
      label: "Espera entre usos (segundos)",
      description: "0 = sem espera. Máximo: 3600. Administradores não esperam.",
      max: 4,
      value: String(cfg.cooldown),
      placeholder: "10",
    }),
    textLabel({
      id: "autoDelete",
      label: "Apagar o aviso depois de (segundos)",
      description: "0 = o aviso fica para sempre. Máximo: 3600.",
      max: 4,
      value: String(cfg.autoDeleteSeconds),
      placeholder: "0",
    })
  );
}

function buildTextModal(cfg) {
  if (cfg.mode === "embed") {
    return modal(
      "nukecfg_modal:text",
      "Texto do embed",
      textLabel({
        id: "embedTitle",
        label: "Título",
        description: "Aceita as variáveis. Vazio = sem título.",
        max: 256,
        value: cfg.embedTitle,
        placeholder: DEFAULTS.embedTitle,
      }),
      textLabel({
        id: "embedDescription",
        label: "Descrição",
        description: "Aceita variáveis e [separador]. Vazio = sem descrição.",
        style: TextInputStyle.Paragraph,
        max: 3500,
        value: cfg.embedDescription,
        placeholder: DEFAULTS.embedDescription,
      }),
      textLabel({
        id: "embedFooter",
        label: "Rodapé",
        description: "Aceita as variáveis. Vazio = sem rodapé.",
        max: 200,
        value: cfg.embedFooter,
      })
    );
  }

  const isText = cfg.mode === "text";
  return modal(
    "nukecfg_modal:text",
    isText ? "Texto da mensagem" : "Texto do container",
    textLabel({
      id: isText ? "text" : "containerText",
      label: "Mensagem",
      description: isText
        ? "Aceita as variáveis. Máximo: 2000 caracteres."
        : "Variáveis + [separador], [separador_largo] e [espaco] sozinhos numa linha.",
      style: TextInputStyle.Paragraph,
      max: isText ? 2000 : 3500,
      value: isText ? cfg.text : cfg.containerText,
      placeholder: DEFAULTS.containerText,
    })
  );
}

function buildColorModal(cfg) {
  return modal(
    "nukecfg_modal:color",
    "Cor da mensagem",
    textLabel({
      id: "color",
      label: "Cor em hexadecimal",
      description: "Ex.: #5865F2. Vazio = sem cor (no embed, usa o azul padrão).",
      max: 7,
      value: cfg.color,
      placeholder: "#5865F2",
    })
  );
}

function buildMediaModal(cfg) {
  return modal(
    "nukecfg_modal:media",
    "Miniatura e imagem",
    uploadLabel({
      id: "thumbFile",
      label: "Enviar miniatura (abre as fotos)",
      description: "Escolha uma imagem (png, jpg, gif ou webp) de até 4 MB. Tem prioridade sobre o campo abaixo.",
    }),
    textLabel({
      id: "thumbnail",
      label: "Ou escreva: avatar, servidor ou um link",
      description: "Vazio ou \"nenhuma\" = sem miniatura. Só vale se nada for enviado acima.",
      max: 300,
      value: ["none", "upload"].includes(cfg.thumbnail) ? "" : cfg.thumbnail,
      placeholder: "avatar",
    }),
    textLabel({
      id: "image",
      label: "Imagem grande (link)",
      description: "Link https:// de uma imagem. Vazio = sem imagem.",
      max: 300,
      value: cfg.image,
      placeholder: "https://...",
    })
  );
}

module.exports = {
  NEXT_ACCESS,
  buildNukeHome,
  buildNukeMessagePanel,
  buildNukeMessageReset,
  PRESET_HEX,
  getNukePart,
  setNukePart,
  buildNukeVariables,
  buildNukeRoles,
  buildNukeChannels,
  buildValuesModal,
  buildTextModal,
  buildColorModal,
  buildMediaModal,
};
