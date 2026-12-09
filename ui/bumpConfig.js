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
const { editorHeader, addEditorFooter, addFormatSelect, addAction, backRow, buildEditorOverview, overviewSelect } = require("./msgEditorKit");
const { group, addSetting, addSpreadRows, stateTag, tabsGroup } = require("./quickRows");
const { textLabel, modal } = require("./modalHelpers");
const { formatInterval } = require("../utils/bump/render");
const { DISBOARD_ID, KIND_LABEL, VARIABLES, DEFAULT_SUCCESS_KEYWORDS } = require("../utils/bump/defaults");

// Painéis do menu: Moderação → Bump reminder

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const btn = (id, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
const MODE_LABEL = { text: "Texto", embed: "Embed", container: "Container (V2)" };
// Opções do select de formato (os mesmos três formatos de antes)
const FORMAT_OPTIONS = [
  { value: "container", label: MODE_LABEL.container, desc: "Components V2, com cor lateral, imagens e separadores" },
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
        `**Canal do lembrete:** ${channel}`,
        `**Bot de bump:** \`${botLabel}\` · comando \`/${cfg.commandName}\``,
        `**Tempo entre bumps:** \`${formatInterval(cfg.intervalMinutes)}\` · **Repetir lembrete:** ${cfg.repeatMinutes ? `a cada \`${formatInterval(cfg.repeatMinutes)}\`` : "`não`"}`,
        `**Cargos marcados no lembrete:** ${mentionRoles(cfg.mentionRoles.filter((id) => guild.roles.cache.has(id)))}`,
        `**Lembrete:** ${onOff(cfg.remind)} · formato \`${MODE_LABEL[cfg.reminder.mode]}\` · marca quem bumpou por último: ${yesNo(cfg.mentionLastBumper)}`,
        `**Agradecimento:** ${onOff(cfg.thank)} · formato \`${MODE_LABEL[cfg.thanks.mode]}\` · marca quem bumpou: ${yesNo(cfg.thanksMention)}`,
        `**Apagar lembrete antigo ao bumpar:** ${yesNo(cfg.deleteOldReminder)}`,
        "",
        `**Último bump:** ${lastLine}`,
        `**Próximo lembrete:** ${nextLine} · **Total de bumps:** \`${state?.totalBumps ?? 0}\``,
        cfg.enabled ? "" : "-# O sistema está desativado: nada será detectado até você ativar.",
      ]
        .filter((line, i, arr) => line !== "" || (arr[i - 1] !== "" && i !== arr.length - 1))
        .join("\n")
    )
  );

  const quick = group("Ajustes rápidos", "Os controles principais do sistema, cada um na sua linha.");
  addSetting(quick, "Sistema de bump", `Agora: ${stateTag(cfg.enabled)}. Liga ou desliga tudo de uma vez.`, btn("bumpcfg_toggle:enabled", cfg.enabled ? "Desativar" : "Ativar", cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success));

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
      desc: "Canal, cargos, mensagens, tempos e ações manuais.",
      buttons: [
        btn("bumpcfg_page:channels", "Canal e cargos"),
        btn("bumpcfg_page:reminder", "Mensagem do lembrete"),
        btn("bumpcfg_page:thanks", "Mensagem do agradecimento"),
        btn("bumpcfg_timing", "Tempos e detecção"),
        btn("bumpcfg_preview", "Pré-visualizar"),
        btn("bumpcfg_send", "Enviar lembrete agora", ButtonStyle.Primary),
        btn("bumpcfg_reset", "Restaurar padrão", ButtonStyle.Danger),
      ],
    },
  ], tab, 3);
  addBackButton(tabsContent, "back_moderacao");

  return [header, status, quick, tabsPicker, tabsContent];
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

// Partes do editor de mensagem (mesmo padrão do /mensagem): seletor principal no topo,
// setas entre as partes e a prévia logo abaixo delas. A parte aberta fica em memória (por servidor e tipo).
const MSG_PARTS = [
  { key: "home", label: "Resumo", desc: "Situação da mensagem" },
  { key: "text", label: "Texto", desc: "Conteúdo e variáveis" },
  { key: "media", label: "Mídia", desc: "Imagens e imagem de canto" },
  { key: "look", label: "Aparência", desc: "Formato, cor e horário" },
];
const openParts = new Map();
const partKey = (guildId, kind) => `${guildId}:${kind}`;
const getBumpPart = (guildId, kind) => openParts.get(partKey(guildId, kind)) ?? "home";
function setBumpPart(guildId, kind, part) {
  const key = MSG_PARTS.some((p) => p.key === part) ? part : "home";
  openParts.set(partKey(guildId, kind), key);
  return key;
}

// Tela inicial da mensagem: mesmo Resumo do /mensagem (seletor, informações, áreas e prévia)
function buildBumpMessageHome(cfg, kind) {
  const msg = cfg[kind];
  const isEmbed = msg.mode === "embed";
  const isContainer = msg.mode === "container";
  const body = isContainer ? msg.containerText : isEmbed ? msg.embedDescription : msg.text;
  const color = isContainer ? msg.containerColor : msg.embedColor;
  const image = isContainer ? msg.containerImage : msg.embedImage;
  const thumb = msg.thumbnailServer || (isContainer ? msg.containerThumbnail : msg.embedThumbnail);
  return buildEditorOverview({
    title: KIND_LABEL[kind],
    intro: "Escolha uma área para editar a mensagem.",
    select: overviewSelect(`bumpcfg_part:${kind}`, MSG_PARTS, "home"),
    infoTitle: "Mensagem",
    infoLines: [
      `**Formato**  \`${MODE_LABEL[msg.mode]}\``,
      `**Texto**  ${String(body ?? "").trim() ? `\`${String(body).trim().length} caracteres\`` : "`vazio`"}`,
      `**Imagens**  \`${(image ? 1 : 0) + (thumb ? 1 : 0)}\`  ·  **Cor**  ${color ? `\`${color}\`` : "`nenhuma`"}`,
      kind === "reminder"
        ? "-# Quem bumpou por último e os cargos escolhidos são marcados numa linha acima da mensagem."
        : '-# Se "Marcar no agradecimento" estiver ligado, quem bumpou é marcado numa linha acima da mensagem.',
    ],
    items: [
      { title: "Conteúdo", sub: "texto e variáveis da mensagem", id: `bumpcfg_go:${kind}:text` },
      { title: "Mídia", sub: "imagens e imagem de canto", id: `bumpcfg_go:${kind}:media` },
      { title: "Aparência", sub: "formato, cor e horário", id: `bumpcfg_go:${kind}:look` },
    ],
    preview: { id: `bumpcfg_preview:${kind}` },
    footer: [btn("bumpcfg_home", "Voltar")],
  });
}

function buildBumpMessagePage(cfg, kind, part = "home") {
  const msg = cfg[kind];
  const isEmbed = msg.mode === "embed";
  const isContainer = msg.mode === "container";
  const current = MSG_PARTS.some((p) => p.key === part) ? part : "home";
  if (current === "home") return buildBumpMessageHome(cfg, kind);
  const at = MSG_PARTS.findIndex((p) => p.key === current);

  const header = editorHeader(
    KIND_LABEL[kind],
    new StringSelectMenuBuilder()
      .setCustomId(`bumpcfg_part:${kind}`)
      .setPlaceholder("Escolha a parte da mensagem para editar")
      .addOptions(MSG_PARTS.map((p) => ({ label: p.label, description: p.desc, value: p.key, default: p.key === current }))),
    {
      intro:
        `-# Formato atual: **${MODE_LABEL[msg.mode]}**. ` +
        (kind === "reminder"
          ? "Quem bumpou por último e os cargos escolhidos são marcados numa linha acima da mensagem."
          : "Se \"Marcar no agradecimento\" estiver ligado, quem bumpou é marcado numa linha acima da mensagem."),
    }
  );

  const body = new ContainerBuilder();

  if (current === "text") {
    const shown = isContainer
      ? [
          "**Container (Components V2)**",
          codeBlock(msg.containerText, 700),
          "-# Uma linha só com `[separador]` vira um separador dentro do container.",
        ]
      : isEmbed
      ? [
          "**Embed**",
          `**Título:** ${inline(msg.embedTitle)}${msg.embedUrl ? " (com link)" : ""}`,
          `**Descrição:** ${codeBlock(msg.embedDescription, 500)}`,
          `**Autor:** ${inline(msg.embedAuthor, 40)} · **Rodapé:** ${inline(msg.embedFooter, 40)}`,
        ]
      : ["**Texto da mensagem**", codeBlock(msg.text, 700)];

    const vars = VARIABLES.map(([name, desc]) => `\`${name}\` ${desc}`).join("\n");
    body
      .addTextDisplayComponents(text(shown.join("\n")), text(`**Variáveis disponíveis**\n-# ${vars.replace(/\n/g, "\n-# ")}`))
      ;
    addAction(body, { title: "Editar texto", desc: "Escreva o conteúdo da mensagem (Container ou texto comum).", id: `bumpcfg_text:${kind}`, emoji: "pencil", style: ButtonStyle.Primary, disabled: isEmbed });
    addAction(body, { title: "Editar embed", desc: "Título, descrição, autor e rodapé da embed.", id: `bumpcfg_embed:${kind}`, emoji: "pencil", disabled: !isEmbed });
    addAction(body, { title: "Restaurar esta mensagem", desc: "Volta o texto e o visual ao padrão.", id: `bumpcfg_resetmsg:${kind}`, emoji: "reload", style: ButtonStyle.Danger });
  }

  if (current === "media") {
    const imageState = isContainer ? msg.containerImage : msg.embedImage;
    const thumbState = msg.thumbnailServer ? "ícone do servidor" : (isContainer ? msg.containerThumbnail : msg.embedThumbnail) ? "link definido" : "nenhuma";
    body.addTextDisplayComponents(
      text(
        [
          "### Imagens",
          `**Imagem:** ${imageState ? "definida" : "nenhuma"}  ·  **Imagem de canto:** ${thumbState}`,
          msg.mode === "text" ? "-# O formato Texto não usa imagens. Troque o formato na parte Aparência." : "-# A imagem de canto pode ser o ícone do servidor ou um link.",
        ].join("\n")
      )
    );
    if (isEmbed) addAction(body, { title: "Imagens e links", desc: "Imagem grande e links da embed.", id: `bumpcfg_media:${kind}`, emoji: "gallery", style: ButtonStyle.Primary });
    if (isContainer) addAction(body, { title: "Cor e imagens", desc: "Cor lateral e imagem do container.", id: `bumpcfg_embed:${kind}`, emoji: "gallery", style: ButtonStyle.Primary });
    addAction(body, { title: `Imagem de canto  ·  ${msg.thumbnailServer ? "Servidor" : "Link"}`, desc: "Alterna entre o ícone do servidor e um link.", id: `bumpcfg_thumb:${kind}`, emoji: "gallery", disabled: msg.mode === "text" });
  }

  if (current === "look") {
    const color = isContainer ? msg.containerColor : msg.embedColor;
    // Formato por select menu (igual ao /mensagem); abaixo ficam cor, imagens e horário
    addFormatSelect(body, {
      customId: `bumpcfg_format:${kind}`,
      current: msg.mode,
      options: FORMAT_OPTIONS,
      hint: "Como a mensagem aparece no canal.",
    });
    body.addSeparatorComponents(new SeparatorBuilder());
    body.addTextDisplayComponents(
      text(
        [
          "### Aparência",
          `**Cor lateral:** ${color ? `\`${color}\`` : "`nenhuma`"}`,
          isEmbed ? `**Horário na embed:** ${yesNo(msg.embedTimestamp)}` : "-# Horário só existe no formato Embed.",
        ].join("\n")
      )
    );
    addAction(body, { title: `Horário na embed  ·  ${yesNo(msg.embedTimestamp)}`, desc: "Mostra a hora de envio no rodapé da embed.", id: `bumpcfg_ts:${kind}`, emoji: msg.embedTimestamp ? "on" : "off", disabled: !isEmbed });
    addAction(body, { title: isContainer ? "Cor e imagens" : "Cor da embed", desc: "Cor lateral e imagens da mensagem.", id: `bumpcfg_embed:${kind}`, emoji: "palette", disabled: !isEmbed && !isContainer });
  }

  addEditorFooter(body, {
    left: { id: `bumpcfg_go:${kind}:${(MSG_PARTS[at - 1] ?? MSG_PARTS[at]).key}`, disabled: at <= 0 },
    right: { id: `bumpcfg_go:${kind}:${(MSG_PARTS[at + 1] ?? MSG_PARTS[at]).key}`, disabled: at >= MSG_PARTS.length - 1 },
    preview: { id: `bumpcfg_preview:${kind}` },
    info: `${KIND_LABEL[kind]}  ·  Parte ${at} de ${MSG_PARTS.length - 1}  ·  ${MSG_PARTS[at].label}`,
  });

  return [header, body, backRow("bumpcfg_home")];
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

module.exports = {
  buildBumpHome,
  buildBumpResetConfirm,
  buildBumpChannels,
  buildBumpMessagePage,
  getBumpPart,
  setBumpPart,
  buildTimingModal,
  buildTextModal,
  buildEmbedModal,
  buildContainerStyleModal,
  buildMediaModal,
};
