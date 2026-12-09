const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  ChannelType,
  TextInputStyle,
} = require("discord.js");
const { stateBtn } = require("./stateBtn");
const { addBackButton } = require("./backButton");
const { editorHeader, partSelectMenu, partHead, buildEditorHub, textBox, imageBox, thumbBox, addColorPick, addPartNav, addFormatSelect, addAction, iconBtn, EMOJI, backRow } = require("./msgEditorKit");
const { COLORS } = require("../utils/msgBuilder/store");
const { SectionBuilder } = require("discord.js");
const { group, addSetting, addSpreadRows, stateTag, tabsGroup } = require("./quickRows");
const { textLabel, modal } = require("./modalHelpers");
const { formatInterval } = require("../utils/bump/render");
const { DISBOARD_ID, KIND_LABEL, VARIABLES, DEFAULT_SUCCESS_KEYWORDS } = require("../utils/bump/defaults");

// Painéis do menu: Moderação → Bump reminder

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const btn = (id, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
const MODE_LABEL = { text: "Texto", embed: "Embed", container: "Container" };
// Opções do select de formato (os mesmos três formatos de antes)
const FORMAT_OPTIONS = [
  { value: "container", label: MODE_LABEL.container, desc: "Caixa com cor lateral, imagens e separadores" },
  { value: "embed", label: MODE_LABEL.embed, desc: "Embed clássico do Discord, com título, cor e imagens" },
  { value: "text", label: MODE_LABEL.text, desc: "Mensagem comum, só texto" },
];
const yesNo = (value) => (value ? "Sim" : "Não");
const onOff = (value) => (value ? "ativado" : "desativado");

const mentionRoles = (list) => (list.length ? list.map((id) => `<@&${id}>`).join(" ") : "`Nenhum`");
const unix = (date) => Math.floor(new Date(date).getTime() / 1000);

// Coloca o texto dentro de um bloco de código sem deixar ``` quebrar o bloco
const codeBlock = (value, max = 600) => {
  const clean = String(value || "").replace(/```/g, "'''");
  const cut = clean.length > max ? `${clean.slice(0, max)}…` : clean;
  return "```\n" + (cut || " ") + "\n```";
};
const inline = (value, max = 80) => {
  const clean = String(value || "").replace(/`/g, "'").replace(/\s+/g, " ");
  return clean ? `\`${clean.length > max ? `${clean.slice(0, max)}…` : clean}\`` : "`vazio`";
};

// ---------- Painel principal ----------

// tab: aba ativa das configurações (mensagens | mais) — padrão: a 1ª
function buildBumpHome(guild, cfg, state, tab) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Bump reminder"),
    text("-# Avisa a hora de dar bump, agradece quem deu e marca essa pessoa no próximo aviso."),
    text(`-# Sistema: **${cfg.enabled ? "ativado" : "desativado"}**`)
  );

  const botLabel = cfg.bumpBotId === DISBOARD_ID ? "DISBOARD" : `ID ${cfg.bumpBotId}`;
  const channel = cfg.channelId && guild.channels.cache.has(cfg.channelId)
    ? `<#${cfg.channelId}>`
    : "`Último canal em que deram bump`";
  const lastLine = state?.lastBumperId
    ? `<@${state.lastBumperId}> · <t:${unix(state.lastBumpAt)}:R>`
    : "`Ninguém ainda`";
  const nextLine =
    state?.nextBumpAt && !state.reminderSent
      ? `<t:${unix(state.nextBumpAt)}:R>`
      : "`Nada agendado (aguardando um bump)`";

  const status = new ContainerBuilder().addTextDisplayComponents(
    text("**Situação atual**"),
    text(
      [
        `**Canal:** ${channel} · **Bot:** \`${botLabel}\` · \`/${cfg.commandName}\``,
        `**Intervalo:** \`${formatInterval(cfg.intervalMinutes)}\` · **Repetir:** ${cfg.repeatMinutes ? `\`${formatInterval(cfg.repeatMinutes)}\`` : "`não`"} · **Cargos:** ${mentionRoles(cfg.mentionRoles.filter((id) => guild.roles.cache.has(id)))}`,
        `**Lembrete:** ${onOff(cfg.remind)} \`${MODE_LABEL[cfg.reminder.mode]}\` · marca último: ${yesNo(cfg.mentionLastBumper)}`,
        `**Agradecimento:** ${onOff(cfg.thank)} \`${MODE_LABEL[cfg.thanks.mode]}\` · marca quem bumpou: ${yesNo(cfg.thanksMention)}`,
        `**Apagar lembrete antigo:** ${yesNo(cfg.deleteOldReminder)} · **Total:** \`${state?.totalBumps ?? 0}\``,
        `**Último:** ${lastLine} · **Próximo:** ${nextLine}`,
        cfg.enabled ? "" : "-# Desativado: nada será detectado.",
      ]
        .filter((line, i, arr) => line !== "" || (arr[i - 1] !== "" && i !== arr.length - 1))
        .join("\n")
    )
  );

  const quick = group("Ajustes rápidos", "Os controles principais do sistema, cada um na sua linha.");
  addSetting(quick, "Sistema de bump", `Agora: ${stateTag(cfg.enabled)}. Liga ou desliga tudo de uma vez.`, btn("bumpcfg_toggle:enabled", cfg.enabled ? "Desativar" : "Ativar", cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success));

  // Acesso ao editor de mensagem: container próprio, uma linha por mensagem, botão de destaque ao lado
  const messages = new ContainerBuilder().addTextDisplayComponents(text("**Mensagens do bump**\n-# Toque em Editar para abrir o editor (texto, mídia e aparência)."));
  [["reminder", "Lembrete", cfg.remind, cfg.reminder.mode], ["thanks", "Agradecimento", cfg.thank, cfg.thanks.mode]].forEach(([kind, label, on, mode], i) => {
    if (i > 0) messages.addSeparatorComponents(new SeparatorBuilder().setDivider(false));
    messages.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${label}**\n-# ${onOff(on)} · ${MODE_LABEL[mode]}`))
        .setButtonAccessory(btn(`bumpcfg_page:${kind}`, "Editar", ButtonStyle.Primary))
    );
  });

  const [tabsPicker, tabsContent] = tabsGroup("bumpcfg_tab", [
    {
      key: "mensagens",
      title: "Lembrete, agradecimento e marcações",
      desc: "O ícone de cada botão mostra se a opção está ligada ou desligada.",
      buttons: [
        stateBtn(btn("bumpcfg_toggle:remind", "Lembrete"), cfg.remind),
        stateBtn(btn("bumpcfg_toggle:thank", "Agradecer"), cfg.thank),
        stateBtn(btn("bumpcfg_toggle:mentionLastBumper", "Marcar último"), cfg.mentionLastBumper),
        stateBtn(btn("bumpcfg_toggle:thanksMention", "Marcar no agradecimento"), cfg.thanksMention),
        stateBtn(btn("bumpcfg_toggle:deleteOldReminder", "Apagar lembrete antigo"), cfg.deleteOldReminder),
      ],
    },
    {
      key: "mais",
      title: "Mais configurações",
      desc: "Canal, cargos, tempos e ações manuais.",
      buttons: [
        btn("bumpcfg_page:channels", "Canal e cargos"),
        btn("bumpcfg_timing", "Tempos e detecção"),
        btn("bumpcfg_preview", "Pré-visualizar"),
        btn("bumpcfg_send", "Enviar lembrete agora", ButtonStyle.Primary),
        btn("bumpcfg_reset", "Restaurar padrão", ButtonStyle.Danger),
      ],
    },
  ], tab, 3);
  addBackButton(tabsContent, "back_moderacao");

  return [header, status, quick, messages, tabsPicker, tabsContent];
}

// ---------- Confirmação de restaurar ----------

function buildBumpResetConfirm() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("### Restaurar padrão?"),
      text("-# Isso apaga TODA a configuração do Bump reminder (canal, cargos, tempos e as duas mensagens). Quem deu o último bump e o horário do próximo lembrete são mantidos.")
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        btn("bumpcfg_reset_yes", "Sim, restaurar", ButtonStyle.Danger),
        btn("bumpcfg_home", "Cancelar")
      )
    );
  return [container];
}

// ---------- Canal e cargos ----------

function buildBumpChannels(guild, cfg) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Canal e cargos do lembrete"),
    text("-# Onde o lembrete é enviado e quem é marcado nele.")
  );

  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId("bumpcfg_channel")
    .setPlaceholder("Selecione o canal do lembrete")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(1);
  if (cfg.channelId && guild.channels.cache.has(cfg.channelId)) channelSelect.setDefaultChannels(cfg.channelId);

  const roleSelect = new RoleSelectMenuBuilder()
    .setCustomId("bumpcfg_roles")
    .setPlaceholder("Selecione os cargos a marcar (opcional)")
    .setMinValues(0)
    .setMaxValues(25);
  const defaults = cfg.mentionRoles.filter((id) => guild.roles.cache.has(id)).slice(0, 25);
  if (defaults.length) roleSelect.setDefaultRoles(...defaults);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Canal do lembrete**"),
      text("-# Deixe vazio para usar o último canal em que alguém deu bump. O agradecimento sempre sai no canal onde o bump foi dado.")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(channelSelect))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("**Cargos marcados no lembrete**"),
      text("-# Estes cargos são marcados toda vez que o lembrete sair (além de quem deu o último bump, se a opção estiver ligada). Vazio = nenhum cargo.")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(roleSelect));
  addBackButton(container, "bumpcfg_home");

  return [header, container];
}

// ---------- Editor de mensagem (lembrete / agradecimento) ----------

// Editor no padrão do /mensagem (ui/msgEditorKit.js): tela inicial "Editor" e as partes Texto, Mídia e Aparência.
// A parte aberta fica em memória (por servidor e tipo).
const PART_ORDER = ["text", "media", "look"];
const MSG_PARTS = ["home", ...PART_ORDER];
const openParts = new Map();
const partKey = (guildId, kind) => `${guildId}:${kind}`;
const getBumpPart = (guildId, kind) => openParts.get(partKey(guildId, kind)) ?? "home";
function setBumpPart(guildId, kind, part) {
  const key = MSG_PARTS.includes(part) ? part : "home";
  openParts.set(partKey(guildId, kind), key);
  return key;
}

// Cores prontas do select (as mesmas do /mensagem), guardadas como #RRGGBB
const hexOfPreset = (c) => `#${c.value.toString(16).padStart(6, "0").toUpperCase()}`;
const PRESET_HEX = Object.fromEntries(Object.entries(COLORS).map(([key, c]) => [key, hexOfPreset(c)]));

// Resumo de uma mensagem (formato, texto, cor, imagens) usado no Editor e nas partes
function summarize(msg) {
  const isEmbed = msg.mode === "embed";
  const isContainer = msg.mode === "container";
  const body = isContainer ? msg.containerText : isEmbed ? msg.embedDescription : msg.text;
  const color = isContainer ? msg.containerColor : isEmbed ? msg.embedColor : "";
  const image = isContainer ? msg.containerImage : isEmbed ? msg.embedImage : "";
  const thumbLink = isContainer ? msg.containerThumbnail : isEmbed ? msg.embedThumbnail : "";
  const thumb = msg.thumbnailServer || thumbLink;
  const colorName = !color ? "sem cor" : Object.entries(PRESET_HEX).find(([, hex]) => hex === String(color).toUpperCase())?.[0] ? COLORS[Object.entries(PRESET_HEX).find(([, hex]) => hex === String(color).toUpperCase())[0]].label : String(color).toUpperCase();
  const imgSub = image && thumb ? "Imagem principal e miniatura" : image ? "Só a imagem principal" : thumb ? "Só a miniatura" : "Nenhuma imagem enviada";
  const len = String(body ?? "").trim().length;
  return {
    isEmbed, isContainer, body, color, image, thumb, thumbLink, colorName, imgSub,
    layout: isContainer ? "Container" : isEmbed ? "Embed" : "Texto",
    textSub: len ? `${len.toLocaleString("pt-BR")} caracteres escritos` : "Nada escrito ainda",
  };
}

const bumpPartSelect = (kind, current) => partSelectMenu(`bumpcfg_part:${kind}`, PART_ORDER, current);

// Tela inicial: o Editor do /mensagem
function buildBumpMessageHome(cfg, kind) {
  const msg = cfg[kind];
  const m = summarize(msg);
  return buildEditorHub({
    name: KIND_LABEL[kind],
    trail: ["Bump reminder", KIND_LABEL[kind]],
    layout: m.layout,
    color: m.colorName,
    image: Boolean(m.image || m.thumb),
    select: partSelectMenu(`bumpcfg_part:${kind}`, PART_ORDER, "home", { placeholder: "Escolha o que configurar" }),
    items: [
      { part: "text", sub: m.textSub, id: `bumpcfg_go:${kind}:text` },
      { part: "media", sub: m.imgSub, id: `bumpcfg_go:${kind}:media` },
      { part: "look", sub: m.layout, id: `bumpcfg_go:${kind}:look` },
    ],
    reset: { id: `bumpcfg_resetmsg:${kind}`, hint: "As opções abaixo editam esta mensagem. A lixeira restaura o padrão." },
    previewId: `bumpcfg_preview:${kind}`,
    backId: "bumpcfg_home",
  });
}

function buildBumpMessageReset(kind) {
  return [
    editorHeader(`Restaurar · ${KIND_LABEL[kind]}`),
    new ContainerBuilder()
      .addTextDisplayComponents(text("### Tem certeza?\n-# O texto, as imagens, a cor e o formato desta mensagem voltam ao padrão. As mensagens já enviadas no canal não mudam."))
      .addActionRowComponents(new ActionRowBuilder().addComponents(btn(`bumpcfg_resetmsg_ok:${kind}`, "Restaurar tudo", ButtonStyle.Danger), btn(`bumpcfg_go:${kind}:home`, "Cancelar"))),
  ];
}

function buildBumpMessagePage(cfg, kind, part = "home") {
  const msg = cfg[kind];
  const m = summarize(msg);
  const current = MSG_PARTS.includes(part) ? part : "home";
  if (current === "home") return buildBumpMessageHome(cfg, kind);

  const head = partHead(current, KIND_LABEL[kind], bumpPartSelect(kind, current));
  const goId = (key) => `bumpcfg_go:${kind}:${key}`;
  const body = [];
  let sub = "";

  if (current === "text") {
    const vars = VARIABLES.map(([name]) => `\`${name}\``).join(" ");
    if (m.isEmbed) {
      body.push(
        textBox({
          body: msg.embedDescription,
          info: [
            `Título: ${msg.embedTitle ? `\`${String(msg.embedTitle).slice(0, 60)}\`` : "`vazio`"}  ·  Autor: ${msg.embedAuthor ? `\`${String(msg.embedAuthor).slice(0, 40)}\`` : "`vazio`"}  ·  Rodapé: ${msg.embedFooter ? `\`${String(msg.embedFooter).slice(0, 40)}\`` : "`vazio`"}`,
            `Variáveis: ${vars}`,
            "Markdown do Discord funciona normalmente. Emojis do servidor entram como `<:nome:id>`.",
          ],
          editId: `bumpcfg_embed:${kind}`,
        })
      );
    } else {
      body.push(
        textBox({
          body: m.body,
          info: [
            m.isContainer ? "Uma linha só com `[separador]` vira um separador dentro do container." : "Mensagem comum, só texto.",
            `Variáveis: ${vars}`,
            "Markdown do Discord funciona normalmente. Emojis do servidor entram como `<:nome:id>`.",
          ],
          editId: `bumpcfg_text:${kind}`,
        })
      );
    }
    sub = m.textSub;
  }

  if (current === "media") {
    const modalId = m.isEmbed ? `bumpcfg_media:${kind}` : `bumpcfg_embed:${kind}`;
    const off = msg.mode === "text";
    const principal = imageBox({
      source: m.image,
      notes: [off ? "O formato Texto não usa imagens. Troque o formato na parte Aparência." : m.isEmbed ? "No Embed, a imagem fica sempre no fim do embed." : "Ela aparece abaixo do texto.", "Link direto de imagem (png, jpg, gif ou webp)."],
      setId: off ? `bumpcfg_go:${kind}:look:i` : modalId,
      delId: `bumpcfg_imgx:${kind}`,
    });
    const miniatura = thumbBox({
      source: m.thumbLink,
      tagText: msg.thumbnailServer ? "`ícone do servidor`" : m.thumbLink ? "`link`" : "`vazia`",
      notes: [m.isEmbed ? "No Embed, aparece no canto do embed." : "Fica ao lado do primeiro trecho de texto.", "Com o ícone do servidor ligado, ele vale no lugar do link."],
      setId: off ? `bumpcfg_go:${kind}:look:t` : `${modalId}:t`,
      delId: `bumpcfg_thumbx:${kind}`,
      disabled: off,
    });
    addAction(miniatura, {
      title: `Ícone do servidor  ·  ${msg.thumbnailServer ? "ligado" : "desligado"}`,
      desc: "Usa a imagem do servidor como miniatura.",
      id: `bumpcfg_thumb:${kind}`,
      emoji: msg.thumbnailServer ? "on" : "off",
      disabled: off,
    });
    body.push(principal, miniatura);
    sub = m.imgSub;
  }

  if (current === "look") {
    const look = new ContainerBuilder();
    addFormatSelect(look, { customId: `bumpcfg_format:${kind}`, current: msg.mode, options: FORMAT_OPTIONS, hint: "O Embed não pode ser misturado com Container ou Apenas imagem na mesma mensagem." });
    if (msg.mode !== "text") {
      addColorPick(look, {
        divide: true,
        selectId: `bumpcfg_color:${kind}`,
        options: [
          { label: "Sem cor", value: "none", default: !m.color },
          ...Object.entries(COLORS).map(([value, c]) => ({ label: c.label, value, default: PRESET_HEX[value] === String(m.color ?? "").toUpperCase() })),
        ],
        label: m.colorName,
        hint: "Aparece na lateral da mensagem.",
        hexId: `bumpcfg_hex:${kind}`,
        hex: m.color ? String(m.color).toUpperCase() : null,
      });
    }
    if (m.isEmbed) {
      look.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(text(`**Horário na embed**  ·  ${msg.embedTimestamp ? "ligado" : "desligado"}\n-# Mostra a hora de envio no rodapé da embed.`))
          .setButtonAccessory(iconBtn(`bumpcfg_ts:${kind}`, msg.embedTimestamp ? EMOJI.on : EMOJI.off))
      );
    }
    body.push(look);
    sub = m.layout;
  }

  addPartNav(body[body.length - 1], {
    order: PART_ORDER,
    current,
    goId,
    previewId: `bumpcfg_preview:${kind}`,
    info: `${KIND_LABEL[kind]}  ·  ${sub}`,
  });

  return [head, ...body, backRow(goId("home"))];
}

// ---------- Modais ----------

function buildTimingModal(cfg) {
  return modal(
    "bumpcfg_modal:timing",
    "Tempos e detecção",
    textLabel({
      id: "interval",
      label: "Tempo entre bumps (minutos)",
      description: "120 = 2 hrs (o DISBOARD libera de 2 em 2 horas). De 1 a 10080.",
      max: 5,
      value: String(cfg.intervalMinutes),
      placeholder: "120",
    }),
    textLabel({
      id: "repeat",
      label: "Repetir o lembrete se ninguém bumpar (min)",
      description: "0 = não repete. Máximo: 1440.",
      max: 4,
      value: String(cfg.repeatMinutes),
      placeholder: "0",
    }),
    textLabel({
      id: "botId",
      label: "ID do bot de bump",
      description: `Padrão: ${DISBOARD_ID} (DISBOARD).`,
      max: 25,
      value: cfg.bumpBotId,
      placeholder: DISBOARD_ID,
    }),
    textLabel({
      id: "command",
      label: "Nome do comando de bump",
      description: "Sem a barra. Padrão: bump.",
      max: 32,
      value: cfg.commandName,
      placeholder: "bump",
    }),
    textLabel({
      id: "keywords",
      label: "Textos que confirmam o bump",
      description: "Separados por vírgula. Vazio = padrão (vários idiomas do DISBOARD).",
      style: TextInputStyle.Paragraph,
      max: 400,
      value: cfg.customKeywords ? cfg.successKeywords.join(", ") : "",
      placeholder: DEFAULT_SUCCESS_KEYWORDS.slice(0, 3).join(", "),
    })
  );
}

function buildTextModal(cfg, kind) {
  if (cfg[kind].mode === "container") {
    return modal(
      `bumpcfg_modal:ctext:${kind}`,
      `Texto: ${KIND_LABEL[kind]}`,
      textLabel({
        id: "text",
        label: "Texto do container",
        description: "Markdown (## títulos, -# pequeno) e variáveis. Uma linha só com [separador] vira separador.",
        style: TextInputStyle.Paragraph,
        max: 3500,
        value: cfg[kind].containerText,
      })
    );
  }
  return modal(
    `bumpcfg_modal:text:${kind}`,
    `Texto: ${KIND_LABEL[kind]}`,
    textLabel({
      id: "text",
      label: "Texto da mensagem",
      description: "Aceita markdown (## títulos, -# texto pequeno) e as variáveis {user}, {interval}, {next}…",
      style: TextInputStyle.Paragraph,
      max: 2000,
      value: cfg[kind].text,
    })
  );
}

function buildContainerStyleModal(cfg, kind) {
  const m = cfg[kind];
  const url = "Link direto começando com https://. Vazio = nenhum.";
  return modal(
    `bumpcfg_modal:cstyle:${kind}`,
    `Cor e imagens: ${KIND_LABEL[kind]}`,
    textLabel({
      id: "color",
      label: "Cor lateral do container (hex)",
      description: "Ex.: #5865F2. Vazio = sem cor.",
      max: 7,
      value: m.containerColor,
      placeholder: "#5865F2",
    }),
    textLabel({ id: "thumbnail", label: "Imagem de canto (link)", description: "Só vale se \"Imagem de canto\" estiver em Link. " + url, max: 500, value: m.containerThumbnail }),
    textLabel({ id: "image", label: "Imagem grande (embaixo)", description: url, max: 500, value: m.containerImage })
  );
}

function buildEmbedModal(cfg, kind) {
  const m = cfg[kind];
  return modal(
    `bumpcfg_modal:embed:${kind}`,
    `Embed: ${KIND_LABEL[kind]}`,
    textLabel({ id: "title", label: "Título", max: 256, value: m.embedTitle }),
    textLabel({
      id: "description",
      label: "Descrição",
      style: TextInputStyle.Paragraph,
      max: 4000,
      value: m.embedDescription,
    }),
    textLabel({
      id: "color",
      label: "Cor (hex)",
      description: "Ex.: #5865F2. Vazio = padrão.",
      max: 7,
      value: m.embedColor,
      placeholder: "#5865F2",
    }),
    textLabel({ id: "author", label: "Autor (texto no topo)", max: 256, value: m.embedAuthor }),
    textLabel({ id: "footer", label: "Rodapé", max: 2048, value: m.embedFooter })
  );
}

function buildMediaModal(cfg, kind) {
  const m = cfg[kind];
  const url = "Link direto começando com https://. Vazio = nenhum.";
  return modal(
    `bumpcfg_modal:media:${kind}`,
    `Imagens e links: ${KIND_LABEL[kind]}`,
    textLabel({ id: "image", label: "Imagem grande", description: url, max: 500, value: m.embedImage }),
    textLabel({ id: "thumbnail", label: "Imagem de canto (link)", description: url, max: 500, value: m.embedThumbnail }),
    textLabel({ id: "url", label: "Link do título", description: url, max: 500, value: m.embedUrl }),
    textLabel({ id: "authorIcon", label: "Ícone do autor", description: url, max: 500, value: m.embedAuthorIcon }),
    textLabel({ id: "footerIcon", label: "Ícone do rodapé", description: url, max: 500, value: m.embedFooterIcon })
  );
}

// Cor sob medida (hexadecimal), aberta pelo ícone de pincel da parte Aparência
function buildHexModal(cfg, kind) {
  const m = cfg[kind];
  const current = m.mode === "container" ? m.containerColor : m.embedColor;
  return modal(
    `bumpcfg_modal:hex:${kind}`,
    `Cor sob medida: ${KIND_LABEL[kind]}`,
    textLabel({ id: "color", label: "Cor em hexadecimal", description: "Ex.: #FF8800. Vazio = sem cor (no Embed, a cor padrão).", max: 7, value: current, placeholder: "#FF8800" })
  );
}

module.exports = {
  buildBumpHome,
  buildHexModal,
  buildBumpResetConfirm,
  buildBumpChannels,
  buildBumpMessagePage,
  buildBumpMessageReset,
  getBumpPart,
  setBumpPart,
  buildTimingModal,
  buildTextModal,
  buildEmbedModal,
  buildContainerStyleModal,
  buildMediaModal,
};
