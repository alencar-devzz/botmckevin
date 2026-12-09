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
        `**Quem usa:** ${ACCESS_LABEL[cfg.access]} · **Pessoas extras:** ${mentionUsers(cfg.users)}`,
        `**Cargos extras:** ${mentionRoles(cfg.roles.filter((id) => guild.roles.cache.has(id)))} · **Bloqueados:** ${mentionRoles(cfg.blockedRoles.filter((id) => guild.roles.cache.has(id)))}`,
        `**Canais:** ${cfg.allowedChannels.length ? mentionChannels(cfg.allowedChannels) : "`Todos`"} · **Protegidos:** ${mentionChannels(cfg.protectedChannels)}`,
        `**Espera:** ${cfg.cooldown ? `\`${cfg.cooldown}s\`` : "`nenhuma`"} · **Apagar aviso:** ${cfg.autoDeleteSeconds ? `\`${cfg.autoDeleteSeconds}s\`` : "`nunca`"} · **Fixar:** ${yesNo(cfg.pin)} · **Notificar:** ${yesNo(cfg.pingExecutor)}`,
        `**Mensagem:** ${MODE_SHORT[cfg.mode]} · cor ${cfg.color && parseColor(cfg.color) !== null ? code(cfg.color) : "`nenhuma`"} · miniatura: ${thumbLabel(cfg.thumbnail)}`,
        `**Log:** ${yesNo(cfg.sendLog)} · **Atualizar ID no bot:** ${yesNo(cfg.migrate)}`,
      ].join("\n")
    )
  );

  const quick = group("Ajustes rápidos", "Os controles principais do comando, cada um na sua linha.");
  addSetting(quick, "Comando nuke", `Agora: ${stateTag(cfg.enabled)}. Liga ou desliga o comando no servidor.`, btn("nukecfg_toggle", cfg.enabled ? "Desativar" : "Ativar", cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success));
  addSetting(quick, "Quem pode usar", `Agora: **${ACCESS_SHORT[cfg.access]}**. Define quem consegue executar o comando.`, btn("nukecfg_access", "Alterar"));

  const [tabsPicker, tabsContent] = tabsGroup("nukecfg_tab", [
    {
      key: "opcoes",
      title: "Durante e depois do nuke",
      desc: "O ícone de cada botão mostra se a opção está ligada ou desligada.",
      buttons: [
        stateBtn(btn("nukecfg_log", "Log"), cfg.sendLog),
        stateBtn(btn("nukecfg_migrate", "Atualizar IDs"), cfg.migrate),
      ],
    },
    {
      key: "aviso",
      title: "Avisos e mensagem",
      desc: "O aviso enviado no canal novo: editor de mensagem, fixar e notificar.",
      sections: [
        {
          title: "Editor · Mensagem do nnuke",
          desc: `${MODE_SHORT[cfg.mode]} · enviada no canal novo. Abre o editor (texto, mídia e aparência).`,
          button: btn("nukecfg_page:msg", "Editar", ButtonStyle.Primary),
        },
      ],
      buttons: [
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

function summarize(cfg) {
  const body = cfg.mode === "container" ? cfg.containerText : cfg.mode === "text" ? cfg.text : cfg.embedDescription;
  const color = cfg.mode !== "text" && cfg.color && parseColor(cfg.color) !== null ? String(cfg.color).toUpperCase() : "";
  const hasImage = isUrl(cfg.image);
  const hasThumb = Boolean(cfg.thumbnail) && cfg.thumbnail !== "none";
  const len = String(body ?? "").trim().length;
  return {
    body,
    color,
    hasImage,
    hasThumb,
    layout: MODE_SHORT[cfg.mode],
    colorName: color ? COLORS[presetKeyOf(color)]?.label ?? color : cfg.mode === "embed" ? "padrão (azul)" : "sem cor",
    imgSub: hasImage && hasThumb ? "Imagem principal e miniatura" : hasImage ? "Só a imagem principal" : hasThumb ? "Só a miniatura" : "Nenhuma imagem enviada",
    textSub: len ? `${len.toLocaleString("pt-BR")} caracteres escritos` : "Texto padrão",
  };
}

const nukePartSelect = (current) => partSelectMenu("nukecfg_part", PART_ORDER, current);

// Tela inicial: o Editor do /mensagem
function buildNukeMessageHome(cfg) {
  const m = summarize(cfg);
  return buildEditorHub({
    name: "Mensagem do nnuke",
    trail: ["nnuke", "Mensagem do nnuke"],
    layout: m.layout,
    color: m.colorName,
    image: m.hasImage || m.hasThumb,
    select: partSelectMenu("nukecfg_part", PART_ORDER, "home", { placeholder: "Escolha o que configurar" }),
    items: [
      { part: "text", sub: m.textSub, id: "nukecfg_go:text" },
      { part: "media", sub: m.imgSub, id: "nukecfg_go:media" },
      { part: "look", sub: m.layout, id: "nukecfg_go:look" },
    ],
    reset: { id: "nukecfg_resetmsg", hint: "As opções abaixo editam esta mensagem. A lixeira restaura o padrão." },
    previewId: "nukecfg_preview",
    backId: "nukecfg_home:aviso",
  });
}

function buildNukeMessageReset() {
  return [
    editorHeader("Restaurar · Mensagem do nnuke"),
    new ContainerBuilder()
      .addTextDisplayComponents(text("### Tem certeza?\n-# O texto, as imagens, a cor e o formato da mensagem voltam ao padrão."))
      .addActionRowComponents(new ActionRowBuilder().addComponents(btn("nukecfg_resetmsg_ok", "Restaurar tudo", ButtonStyle.Danger), btn("nukecfg_go:home", "Cancelar"))),
  ];
}

function buildNukeMessagePanel(guild, cfg, part = "home") {
  const current = MSG_PARTS.includes(part) ? part : "home";
  if (current === "home") return buildNukeMessageHome(cfg);
  const m = summarize(cfg);
  const head = partHead(current, "Mensagem do nnuke", nukePartSelect(current));
  const body = [];
  let sub = "";

  if (current === "text") {
    const vars = VARIABLES.map(([name]) => code(name)).join(" ");
    const info = [];
    if (cfg.mode === "embed") {
      info.push(
        `Título: ${cfg.embedTitle.trim() ? code(clip(cfg.embedTitle, 60)) : "`vazio`"}  ·  Rodapé: ${cfg.embedFooter.trim() ? code(clip(cfg.embedFooter, 60)) : "`vazio`"}`
      );
    }
    info.push(cfg.mode === "container" ? "Uma linha só com `[separador]` vira um separador dentro do container." : "Mensagem enviada no canal novo, logo depois de recriar.");
    info.push(`Variáveis: ${vars}`, "Markdown do Discord funciona normalmente. Emojis do servidor entram como `<:nome:id>`.");
    body.push(textBox({ body: m.body, empty: "Nenhum texto: usa o padrão.", info, editId: "nukecfg_text" }));
    sub = m.textSub;
  }

  if (current === "media") {
    const off = cfg.mode === "text";
    const principal = imageBox({
      source: m.hasImage ? cfg.image : null,
      notes: [off ? "O formato Texto não usa imagens. Troque o formato na parte Aparência." : cfg.mode === "embed" ? "No Embed, a imagem fica sempre no fim do embed." : "Ela aparece abaixo do texto.", "Link direto de imagem (png, jpg, gif ou webp)."],
      setId: off ? "nukecfg_go:look:i" : "nukecfg_media",
      delId: "nukecfg_imgx",
    });
    const miniatura = thumbBox({
      source: m.hasThumb ? cfg.thumbnail : null,
      tagText: m.hasThumb ? `\`${thumbLabel(cfg.thumbnail)}\`` : "`vazia`",
      notes: ["Fica ao lado do primeiro trecho de texto.", "Pode ser a foto de quem usou, o ícone do servidor, um arquivo ou um link."],
      setId: off ? "nukecfg_go:look:t" : "nukecfg_media:t",
      delId: "nukecfg_thumbx",
      disabled: off,
    });
    body.push(principal, miniatura);
    sub = m.imgSub;
  }

  if (current === "look") {
    const look = new ContainerBuilder();
    addFormatSelect(look, { customId: "nukecfg_format", current: cfg.mode, options: FORMAT_OPTIONS, hint: "O Embed não pode ser misturado com Container ou Apenas imagem na mesma mensagem." });
    if (cfg.mode !== "text") {
      addColorPick(look, {
        divide: true,
        selectId: "nukecfg_colorpick",
        options: [
          { label: "Sem cor", value: "none", default: !m.color },
          ...Object.entries(COLORS).map(([value, c]) => ({ label: c.label, value, default: presetKeyOf(m.color) === value })),
        ],
        label: m.colorName,
        hint: "Aparece na lateral da mensagem.",
        hexId: "nukecfg_color",
        hex: m.color || null,
      });
    }
    if (cfg.mode === "embed") {
      look.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(text(`**Horário no rodapé**  ·  ${cfg.embedTimestamp ? "ligado" : "desligado"}\n-# Mostra a hora de envio na embed.`))
          .setButtonAccessory(iconBtn("nukecfg_stamp", cfg.embedTimestamp ? EMOJI.on : EMOJI.off))
      );
    }
    body.push(look);
    sub = m.layout;
  }

  addPartNav(body[body.length - 1], {
    order: PART_ORDER,
    current,
    goId: (key) => `nukecfg_go:${key}`,
    previewId: "nukecfg_preview",
    info: `Mensagem do nnuke  ·  ${sub}`,
  });

  return [head, ...body, backRow("nukecfg_go:home")];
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
