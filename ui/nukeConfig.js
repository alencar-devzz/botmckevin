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
} = require("discord.js");
const { stateBtn } = require("./stateBtn");
const { addBackButton } = require("./backButton");
const { editorHeader, addEditorFooter, addFormatSelect, addAction, backRow, buildEditorOverview, overviewSelect } = require("./msgEditorKit");
const { group, addSetting, addSpreadRows, stateTag, tabsGroup } = require("./quickRows");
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
const NEXT_ACCESS = { staff: "roles", roles: "admin", admin: "staff" };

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

// ---------- Painel principal ----------

// tab: aba ativa das configurações (opcoes | mais) — padrão: a 1ª
function buildNukeHome(guild, cfg, tab) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Comando nnuke"),
    text("-# Recria o canal do zero (nome, permissões, categoria e posição), apaga o antigo e envia o aviso no novo."),
    text(`-# Comando: **${cfg.enabled ? "ativado" : "desativado"}**`)
  );

  const status = new ContainerBuilder().addTextDisplayComponents(
    text("**Situação atual**"),
    text(
      [
        `**Quem pode usar:** ${ACCESS_LABEL[cfg.access]}`,
        `**Cargos extras:** ${mentionRoles(cfg.roles.filter((id) => guild.roles.cache.has(id)))}`,
        `**Cargos bloqueados:** ${mentionRoles(cfg.blockedRoles.filter((id) => guild.roles.cache.has(id)))}`,
        `**Pessoas extras:** ${mentionUsers(cfg.users)}`,
        `**Canais permitidos:** ${cfg.allowedChannels.length ? mentionChannels(cfg.allowedChannels) : "`Todos`"}`,
        `**Canais protegidos:** ${mentionChannels(cfg.protectedChannels)}`,
        `**Espera entre usos:** ${cfg.cooldown ? `\`${cfg.cooldown}s\`` : "`nenhuma`"} · **Apagar o aviso depois de:** ${cfg.autoDeleteSeconds ? `\`${cfg.autoDeleteSeconds}s\`` : "`nunca`"}`,
        `**Mensagem:** ${MODE_SHORT[cfg.mode]} · cor ${cfg.color && parseColor(cfg.color) !== null ? code(cfg.color) : "`nenhuma`"} · miniatura: ${thumbLabel(cfg.thumbnail)}`,
        `**Registrar no log de canais:** ${yesNo(cfg.sendLog)} · **Atualizar o ID nas configurações do bot:** ${yesNo(cfg.migrate)}`,
        `**Fixar o aviso:** ${yesNo(cfg.pin)} · **Notificar quem usou:** ${yesNo(cfg.pingExecutor)}`,
        "-# Administradores e o dono sempre podem usar (respeitando os canais protegidos).",
      ].join("\n")
    )
  );

  const quick = group("Ajustes rápidos", "Os controles principais do comando, cada um na sua linha.");
  addSetting(quick, "Comando nuke", `Agora: ${stateTag(cfg.enabled)}. Liga ou desliga o comando no servidor.`, btn("nukecfg_toggle", cfg.enabled ? "Desativar" : "Ativar", cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success));
  addSetting(quick, "Quem pode usar", `Agora: **${ACCESS_SHORT[cfg.access]}**. Define quem consegue executar o comando.`, btn("nukecfg_access", "Alterar"));
  addSetting(quick, "Mensagem", "Texto e visual da mensagem enviada depois do nuke.", btn("nukecfg_page:msg", "Editar", ButtonStyle.Primary));

  const [tabsPicker, tabsContent] = tabsGroup("nukecfg_tab", [
    {
      key: "opcoes",
      title: "Durante e depois do nuke",
      desc: "O ícone de cada botão mostra se a opção está ligada ou desligada.",
      buttons: [
        stateBtn(btn("nukecfg_log", "Log"), cfg.sendLog),
        stateBtn(btn("nukecfg_migrate", "Atualizar IDs"), cfg.migrate),
        stateBtn(btn("nukecfg_pin", "Fixar"), cfg.pin),
        stateBtn(btn("nukecfg_ping", "Notificar"), cfg.pingExecutor),
      ],
    },
    {
      key: "mais",
      title: "Mais configurações",
      desc: "Cargos, canais, tempos e restauração.",
      buttons: [
        btn("nukecfg_page:roles", "Cargos e pessoas"),
        btn("nukecfg_page:channels", "Canais"),
        btn("nukecfg_edit", "Tempos"),
        btn("nukecfg_reset", "Restaurar padrão", ButtonStyle.Danger),
      ],
    },
  ], tab, 4);
  addBackButton(tabsContent, "back_moderacao");

  return [header, status, quick, tabsPicker, tabsContent];
}

// ---------- Mensagem ----------

// Partes do editor da mensagem (mesmo padrão do /mensagem): seletor principal no topo, setas entre as partes
// e a prévia logo abaixo delas. A parte aberta fica em memória (por servidor).
// Opções do select de formato (mesmos três formatos de antes: Container, Embed e Texto)
const FORMAT_OPTIONS = [
  { value: "container", label: MODE_SHORT.container, desc: "Components V2, com cor lateral, miniatura e separadores" },
  { value: "embed", label: MODE_SHORT.embed, desc: "Embed clássico do Discord, com cor, texto e imagem" },
  { value: "text", label: MODE_SHORT.text, desc: "Mensagem comum, só texto" },
];

const MSG_PARTS = [
  { key: "home", label: "Resumo", desc: "Situação da mensagem" },
  { key: "text", label: "Texto", desc: "Conteúdo e variáveis" },
  { key: "media", label: "Mídia", desc: "Miniatura e imagem grande" },
  { key: "look", label: "Aparência", desc: "Formato, cor e horário" },
];
const openParts = new Map();
const getNukePart = (guildId) => openParts.get(guildId) ?? "home";
function setNukePart(guildId, part) {
  const key = MSG_PARTS.some((p) => p.key === part) ? part : "home";
  openParts.set(guildId, key);
  return key;
}

// Tela inicial da mensagem: mesmo Resumo do /mensagem (seletor, informações, áreas e prévia)
function buildNukeMessageHome(cfg) {
  const text_ = cfg.mode === "container" ? cfg.containerText : cfg.mode === "text" ? cfg.text : cfg.embedDescription;
  const color = cfg.mode !== "text" && cfg.color && parseColor(cfg.color) !== null ? code(cfg.color) : cfg.mode === "embed" ? "`padrão (azul)`" : "`nenhuma`";
  const images = (isUrl(cfg.image) ? 1 : 0) + (cfg.thumbnail && cfg.thumbnail !== "none" ? 1 : 0);
  return buildEditorOverview({
    title: "Mensagem do nnuke",
    intro: "Escolha uma área para editar a mensagem.",
    select: overviewSelect("nukecfg_part", MSG_PARTS, "home"),
    infoTitle: "Mensagem",
    infoLines: [
      `**Formato**  ${code(MODE_LABEL[cfg.mode])}`,
      `**Texto**  ${String(text_ ?? "").trim() ? `\`${String(text_).trim().length} caracteres\`` : "`padrão`"}`,
      `**Imagens**  \`${images}\`  ·  **Cor**  ${color}`,
      "-# Enviada no canal novo, logo depois de recriar. Use as variáveis.",
    ],
    items: [
      { title: "Conteúdo", sub: "texto e variáveis da mensagem", id: "nukecfg_go:text" },
      { title: "Mídia", sub: "miniatura e imagem grande", id: "nukecfg_go:media" },
      { title: "Aparência", sub: "formato, cor e horário", id: "nukecfg_go:look" },
    ],
    preview: { id: "nukecfg_preview" },
    footer: [btn("nukecfg_home", "Voltar")],
  });
}

function buildNukeMessagePanel(guild, cfg, part = "home") {
  const current = MSG_PARTS.some((p) => p.key === part) ? part : "home";
  if (current === "home") return buildNukeMessageHome(cfg);
  const at = MSG_PARTS.findIndex((p) => p.key === current);

  const header = editorHeader(
    "Mensagem do nnuke",
    new StringSelectMenuBuilder()
      .setCustomId("nukecfg_part")
      .setPlaceholder("Escolha a parte da mensagem para editar")
      .addOptions(MSG_PARTS.map((p) => ({ label: p.label, description: p.desc, value: p.key, default: p.key === current }))),
    { intro: "-# Enviada no canal novo, logo depois de recriar. Use as variáveis." }
  );

  const body = new ContainerBuilder();

  if (current === "text") {
    const lines = [`**Formato:** ${MODE_LABEL[cfg.mode]}`];
    if (cfg.mode === "container") {
      lines.push(`**Texto:** ${cfg.containerText.trim() ? code(clip(cfg.containerText, 140)) : "`(vazio: usa o padrão)`"}`);
    } else if (cfg.mode === "text") {
      lines.push(`**Texto:** ${cfg.text.trim() ? code(clip(cfg.text, 140)) : "`(vazio: usa o padrão)`"}`);
    } else {
      lines.push(
        `**Título:** ${cfg.embedTitle.trim() ? code(clip(cfg.embedTitle, 80)) : "`(vazio)`"}`,
        `**Descrição:** ${cfg.embedDescription.trim() ? code(clip(cfg.embedDescription, 120)) : "`(vazia)`"}`,
        `**Rodapé:** ${cfg.embedFooter.trim() ? code(clip(cfg.embedFooter, 80)) : "`(vazio)`"}`
      );
    }
    body.addTextDisplayComponents(text("### Texto atual"), text(lines.join("\n")));
    addAction(body, { title: "Editar texto", desc: "Escreva o conteúdo da mensagem.", id: "nukecfg_text", emoji: "pencil", style: ButtonStyle.Primary });
    addAction(body, { title: "Variáveis", desc: "Veja o que pode usar no texto.", id: "nukecfg_vars", emoji: "more" });
    addAction(body, { title: "Restaurar mensagem", desc: "Volta o texto e o visual ao padrão.", id: "nukecfg_resetmsg", emoji: "reload", style: ButtonStyle.Danger });
  }

  if (current === "media") {
    body.addTextDisplayComponents(
      text(
        [
          "### Miniatura e imagem",
          cfg.mode === "text"
            ? "-# O formato Texto não usa imagens. Troque o formato na parte Aparência."
            : `**Miniatura:** ${thumbLabel(cfg.thumbnail)}${isUrl(cfg.thumbnail) ? ` ${code(clip(cfg.thumbnail, 60))}` : ""}\n**Imagem grande:** ${isUrl(cfg.image) ? code(clip(cfg.image, 60)) : "`nenhuma`"}`,
        ].join("\n")
      )
    );
    if (cfg.mode !== "text") addAction(body, { title: "Miniatura e imagem", desc: "Defina a miniatura e a imagem grande.", id: "nukecfg_media", emoji: "gallery", style: ButtonStyle.Primary });
  }

  if (current === "look") {
    const lines = [];
    if (cfg.mode !== "text") {
      lines.push(`**Cor:** ${cfg.color && parseColor(cfg.color) !== null ? code(cfg.color) : cfg.mode === "embed" ? "`padrão (azul)`" : "`nenhuma`"}`);
    }
    if (cfg.mode === "embed") lines.push(`**Horário no rodapé:** ${yesNo(cfg.embedTimestamp)}`);
    lines.push("-# O formato Container usa Components V2, com cor lateral, miniatura e separadores.");

    // Formato por select menu (igual ao /mensagem); cor e horário continuam como opções ao lado de um ícone
    addFormatSelect(body, {
      customId: "nukecfg_format",
      current: cfg.mode,
      options: FORMAT_OPTIONS,
      hint: "Como a mensagem aparece no canal.",
    });
    body.addSeparatorComponents(new SeparatorBuilder());
    body.addTextDisplayComponents(text("### Aparência"), text(lines.join("\n")));
    if (cfg.mode !== "text") addAction(body, { title: "Cor", desc: "Cor lateral da mensagem.", id: "nukecfg_color", emoji: "palette" });
    if (cfg.mode === "embed") addAction(body, { title: `Horário no rodapé  ·  ${yesNo(cfg.embedTimestamp)}`, desc: "Mostra a hora de envio na embed.", id: "nukecfg_stamp", emoji: cfg.embedTimestamp ? "on" : "off" });
  }

  addEditorFooter(body, {
    left: { id: `nukecfg_go:${(MSG_PARTS[at - 1] ?? MSG_PARTS[at]).key}`, disabled: at <= 0 },
    right: { id: `nukecfg_go:${(MSG_PARTS[at + 1] ?? MSG_PARTS[at]).key}`, disabled: at >= MSG_PARTS.length - 1 },
    preview: { id: "nukecfg_preview" },
    info: `Parte ${at} de ${MSG_PARTS.length - 1}  ·  ${MSG_PARTS[at].label}`,
  });

  return [header, body, backRow("nukecfg_home")];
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

function buildNukeRoles(guild, cfg) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Quem pode usar o nnuke"),
    text(`-# Modo atual: **${ACCESS_LABEL[cfg.access]}**. Troque o modo na tela anterior (botão "Quem usa").`)
  );

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Cargos que podem usar**"),
      text(
        cfg.access === "admin"
          ? '-# O modo está em "Só administradores": esta lista não tem efeito agora.'
          : cfg.access === "staff"
            ? "-# No modo Equipe, estes cargos usam o comando além da equipe do servidor."
            : "-# Só quem tem pelo menos um destes cargos usa o comando."
      )
    )
    .addActionRowComponents(roleSelect("nukecfg_roles", "Selecione os cargos permitidos", guild, cfg.roles))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("**Cargos bloqueados**"),
      text("-# Quem tiver algum destes cargos não consegue usar (administradores ignoram o bloqueio).")
    )
    .addActionRowComponents(roleSelect("nukecfg_blockedroles", "Selecione os cargos bloqueados", guild, cfg.blockedRoles))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("**Pessoas que podem usar**"),
      text("-# Estas pessoas usam o comando em qualquer modo (a não ser que tenham um cargo bloqueado).")
    )
    .addActionRowComponents(userSelect("nukecfg_users", "Selecione as pessoas permitidas", cfg.users));
  addBackButton(container, "nukecfg_home");

  return [header, container];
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

function buildNukeChannels(guild, cfg) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Canais do comando nnuke"),
    text("-# Defina onde o comando pode (ou não) recriar canais.")
  );

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Canais permitidos**"),
      text("-# Se escolher algum, o comando só funciona neles. Vazio = funciona em qualquer canal de texto.")
    )
    .addActionRowComponents(channelSelect("nukecfg_allowedch", "Selecione os canais permitidos", guild, cfg.allowedChannels))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("**Canais protegidos**"),
      text("-# Estes canais nunca podem ser recriados, nem por administradores (ex.: regras, logs, anúncios).")
    )
    .addActionRowComponents(channelSelect("nukecfg_protectedch", "Selecione os canais protegidos", guild, cfg.protectedChannels));
  addBackButton(container, "nukecfg_home");

  return [header, container];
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
