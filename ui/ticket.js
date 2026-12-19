const {
  SeparatorSpacingSize,
  MessageFlags,
  EmbedBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require("discord.js");
const { applyVars, getOption, optionEmoji, DEFAULTS } = require("../utils/ticketSettings");
const { buildStaffOverflowMenuJSON } = require("./ticketStaff");
const {
  stripTokens,
  addTemplate,
  buildGallery,
  usesImageToken,
  startsWithSeparator,
  splitAtFirstToken,
} = require("../utils/ticketTemplate");

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const isBlank = (value) => !value || !String(value).trim();

const STYLE_MAP = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

// Texto informativo do painel (como funciona + categorias)
function infoText(panel) {
  const lines = [
    "**Como funciona**",
    "-# Ao abrir, criamos um tópico privado só para você e a equipe responsável.",
  ];

  if (panel.mode === "select" && panel.options.length > 1) {
    lines.push("", "**Categorias de atendimento**");
    for (const opt of panel.options.slice(0, 8)) {
      lines.push(`• ${optionEmoji(opt) ? `${opt.emoji.trim()} ` : ""}**${opt.label}**${opt.description ? ` · ${opt.description}` : ""}`);
    }
    if (panel.options.length > 8) lines.push(`-# E mais ${panel.options.length - 8} opção(ões) no menu.`);
  }
  return lines.join("\n").slice(0, 1500);
}

// Botão ou select menu que abre o ticket
function buildControls(panel, off) {
  if (panel.mode === "button") {
    const opt = panel.options[0];
    const label = (panel.buttonLabel || opt?.label || "Abrir ticket").slice(0, 80);
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ticket_open:${panel.id}`)
        .setLabel(label)
        .setStyle(STYLE_MAP[panel.buttonStyle] ?? ButtonStyle.Primary)
        .setDisabled(off)
    );
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`ticket_open:${panel.id}`)
    .setDisabled(off)
    .addOptions(
      panel.options.slice(0, 25).map((opt) => {
        const item = { label: opt.label.slice(0, 100), value: opt.key };
        if (opt.description) item.description = opt.description.slice(0, 100);
        const emoji = optionEmoji(opt);
        if (emoji) item.emoji = emoji;
        return item;
      })
    );
  if (panel.placeholder) select.setPlaceholder(panel.placeholder.slice(0, 150));
  return new ActionRowBuilder().addComponents(select);
}

// Painel no formato Embed clássico (mensagem sem Componentes V2)
function buildPanelEmbeds(panel, items, thumb) {
  const gap = panel.panelWide ? "\n\u200b\n\u200b\n" : "\n\n";
  // No embed não há separadores nem imagens no meio do texto: o separador vira linha em branco
  const plain = (value) => stripTokens(String(value ?? "").replace(/\{separador(_largo)?\}/gi, `${gap}`));
  const footer = plain(panel.footer);

  const description = [
    plain(panel.title),
    plain(panel.description),
    panel.showInfo ? infoText(panel) : "",
    panel.enabled ? "" : "-# Atendimento temporariamente indisponível.",
    footer ? footer.split("\n").map((l) => (l.trim() ? `-# ${l}` : l)).join("\n") : "",
  ]
    .filter(Boolean)
    .join(gap)
    .slice(0, 4096);

  const main = new EmbedBuilder().setDescription(description || "\u200b");
  if (panel.color != null) main.setColor(panel.color);
  if (thumb) main.setThumbnail(thumb);
  if (!items.length) return [main];

  // Embeds com o mesmo link são agrupados pelo Discord numa grade de até 4 imagens
  const link = "https://discord.com";
  main.setImage(items[0]);
  if (items.length > 1) main.setURL(link);
  return [main, ...items.slice(1, 5).map((url) => new EmbedBuilder().setURL(link).setImage(url))];
}

// Mensagem pronta do painel, no formato escolhido: { components, embeds, flags }
function buildTicketPanelMessage(panel, media = null, { preview = false } = {}) {
  if (panel.panelFormat !== "embed") {
    return { components: buildTicketPanel(panel, media, { preview }), embeds: [], flags: MessageFlags.IsComponentsV2 };
  }
  const items = media?.panel.items ?? panel.panelImages.filter((u) => /^https?:/i.test(u));
  const thumb = media ? media.panel.thumb : /^https?:/i.test(panel.panelThumb ?? "") ? panel.panelThumb : null;
  return {
    components: [buildControls(panel, preview || !panel.enabled)],
    embeds: buildPanelEmbeds(panel, items, thumb),
    flags: 0,
  };
}

// Painel enviado em um canal: imagens + textos + select menu ou botão
// media = { panel: { items } } (de utils/ticketMedia). Sem media, usa só links.
// preview = true deixa os controles desativados (prévia no menu de configuração)
function buildTicketPanel(panel, media = null, { preview = false } = {}) {
  const off = preview || !panel.enabled;
  const container = new ContainerBuilder();
  if (panel.color != null) container.setAccentColor(panel.color);

  const items = media?.panel.items ?? panel.panelImages.filter((u) => /^https?:/i.test(u));
  const thumb = media ? media.panel.thumb : /^https?:/i.test(panel.panelThumb ?? "") ? panel.panelThumb : null;
  // Sem marcador {imagem} nos textos, as imagens ficam acima ou abaixo dos textos (escolha no menu). Com marcador, vão onde a pessoa pôs.
  const customImages = usesImageToken(panel.title, panel.description, panel.footer);
  const showGallery = items.length && !customImages;
  if (showGallery && panel.panelImagesPos !== "below") container.addMediaGalleryComponents(buildGallery(items));

  // Texto livre: título e descrição aparecem exatamente como foram digitados.
  // Com imagem de canto, o primeiro trecho de texto (antes de qualquer marcador) vai numa seção com a miniatura ao lado.
  let titleRest = panel.title;
  let descRest = panel.description;
  if (thumb) {
    const t = splitAtFirstToken(panel.title);
    const sectionTexts = [];
    if (t.head.trim()) sectionTexts.push(t.head.trim());
    let consumedDesc = false;
    if (!t.rest) {
      const d = splitAtFirstToken(panel.description);
      if (d.head.trim()) sectionTexts.push(d.head.trim());
      descRest = d.rest;
      consumedDesc = true;
    }
    if (sectionTexts.length) {
      titleRest = t.rest;
      container.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(...sectionTexts.slice(0, 3).map((t2) => text(t2)))
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb))
      );
    } else {
      descRest = panel.description;
      if (consumedDesc) titleRest = panel.title;
    }
  }
  addTemplate(container, titleRest, { images: items });
  addTemplate(container, descRest, { images: items });

  if (showGallery && panel.panelImagesPos === "below") container.addMediaGalleryComponents(buildGallery(items));

  if (panel.showInfo) {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addTextDisplayComponents(text(infoText(panel)));
  }

  if (!panel.enabled) {
    container.addTextDisplayComponents(text("-# Atendimento temporariamente indisponível."));
  }

  container.addActionRowComponents(buildControls(panel, off));

  if (panel.footer) {
    container.addSeparatorComponents(new SeparatorBuilder());
    addTemplate(container, panel.footer, { images: items, prefix: "-# " });
  }

  if (panel.panelWide) {
    for (const c of container.components) {
      if (c instanceof SeparatorBuilder) c.setSpacing(SeparatorSpacingSize.Large);
    }
  }

  // Texto puro: os mesmos componentes, soltos na mensagem (sem a caixa)
  return panel.panelFormat === "text" ? [...container.components] : [container];
}

// Container dentro do tópico do ticket
// record = { number, reason, createdAt } (pode ser null em tickets antigos)
function buildTicketContainer({
  panel,
  option: optionInput,
  author,
  record = null,
  claimedBy = null,
  guildName = "",
  media = null,
}) {
  const opt = optionInput ?? getOption(panel, "geral");
  const vars = {
    user: `<@${author.id}>`,
    username: author.username,
    option: opt.label,
    server: guildName,
    number: record?.number ?? "",
  };

  const heading = applyVars(panel.internalHeading, vars);
  const message = applyVars(opt.message ?? panel.internalMessage, vars);

  // "Assumido por" mostra só o nome (tag) do staff, sem menção
  const claimedName = claimedBy ? String(claimedBy.tag ?? claimedBy.username).replaceAll("`", "'") : null;
  const info = [`**Assumido por:** ${claimedName ? `\`${claimedName}\`` : "`ninguém`"}`];
  if (panel.showAuthorLine) info.push(`**Aberto por:** <@${author.id}>`);
  if (panel.showOptionLine) info.push(`**Opção selecionada:**\n\`\`\`${opt.label}\`\`\``);

  // Texto livre (sem ## automático). Dentro da seção só cabe texto: se o título tiver um marcador
  // ({separador}, {imagem}...), o que vem depois dele é colocado logo abaixo da seção.
  // Textos vazios não geram componente (o Discord recusa texto em branco)
  const { head: headingHead, rest: headingRest } = splitAtFirstToken(heading);
  const sectionTexts = [];
  if (headingHead.trim()) sectionTexts.push(text(headingHead.trim()));
  sectionTexts.push(text(info.join("\n")));

  // Imagem de canto: a escolhida no menu; sem ela, o avatar de quem abriu o ticket
  const customThumb = media ? media.internal.thumb : /^https?:/i.test(panel.internalThumb ?? "") ? panel.internalThumb : null;
  const section = new SectionBuilder()
    .addTextDisplayComponents(...sectionTexts)
    .setThumbnailAccessory(
      new ThumbnailBuilder().setURL(customThumb ?? author.displayAvatarURL({ extension: "png", size: 256 }))
    );

  const container = new ContainerBuilder().addSectionComponents(section);

  const items = media?.internal.items ?? panel.internalImages.filter((u) => /^https?:/i.test(u));
  const customImages = usesImageToken(heading, opt.title, message);
  const galleryAbove = items.length && !customImages && panel.internalImagesPos === "above";
  if (galleryAbove) container.addMediaGalleryComponents(buildGallery(items));

  addTemplate(container, headingRest, { images: items });

  // Título da opção + mensagem: texto livre (sem ## automático)
  const body = [opt.title, message].filter((part) => part && String(part).trim()).join("\n");
  if (body) {
    if (!startsWithSeparator(body)) container.addSeparatorComponents(new SeparatorBuilder());
    addTemplate(container, body, { images: items });
  }

  // Cor fixa, configurável pelo painel. Não muda quando o ticket é assumido.
  if (panel.internalColor != null) container.setAccentColor(panel.internalColor);

  if (record?.reason) {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addTextDisplayComponents(
      text(`**Motivo informado**\n\`\`\`\n${record.reason.slice(0, 600)}\n\`\`\``)
    );
  }

  if (items.length && !customImages && !galleryAbove) container.addMediaGalleryComponents(buildGallery(items));

  if (panel.showTicketFooter) {
    const footer = [`Painel: ${panel.name}`];
    if (record?.number) footer.push(`Ticket N°${record.number}`);
    if (record?.createdAt) footer.push(`Aberto <t:${Math.floor(new Date(record.createdAt).getTime() / 1000)}:R>`);
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addTextDisplayComponents(text(`-# ${footer.join(" · ")}`));
  }

  const claimButton = new ButtonBuilder()
    .setCustomId(`ticket_claim:${author.id}:${panel.id}:${opt.key}`)
    .setLabel((claimedBy ? panel.claimedButtonLabel : panel.claimButtonLabel).slice(0, 80))
    .setStyle(claimedBy ? ButtonStyle.Secondary : STYLE_MAP[panel.claimButtonStyle] ?? ButtonStyle.Success)
    .setDisabled(Boolean(claimedBy));

  const closeButton = new ButtonBuilder()
    .setCustomId(`ticket_close:${panel.id}:${opt.key}`)
    .setLabel(panel.closeButtonLabel.slice(0, 80))
    .setStyle(STYLE_MAP[panel.closeButtonStyle] ?? ButtonStyle.Danger);

  const claimEmoji = optionEmoji({ emoji: panel.claimButtonEmoji });
  if (claimEmoji) claimButton.setEmoji(claimEmoji);
  const closeEmoji = optionEmoji({ emoji: panel.closeButtonEmoji });
  if (closeEmoji) closeButton.setEmoji(closeEmoji);

  // Ordem fixa: Assumir, Finalizar e, por último, o menu de três pontos do Painel staff (Overflow Menu, sem label).
  // O menu só surge depois de assumido (configurável em /menu > Tickets > Painel staff).
  const buttons = [claimButton, closeButton];
  const overflowMenu = claimedBy && panel.staff?.enabled ? buildStaffOverflowMenuJSON(panel) : null;
  // O discord.js 14 não conhece o tipo 25: entra um botão de reserva e, na hora de gerar o JSON, ele é trocado pelo menu
  if (overflowMenu) buttons.push(new ButtonBuilder().setCustomId(OVERFLOW_SLOT).setLabel("-").setStyle(ButtonStyle.Secondary));

  container.addActionRowComponents(new ActionRowBuilder().addComponents(...buttons));
  return overflowMenu ? withOverflowMenu(container, overflowMenu) : container;
}

// Reserva do menu de três pontos (nunca chega ao Discord)
const OVERFLOW_SLOT = "tstaff_overflow_slot";

// Troca o botão de reserva pelo JSON do Overflow Menu (tipo 25) depois que o builder já validou o container
function withOverflowMenu(container, menu) {
  const toJSON = container.toJSON.bind(container);
  container.toJSON = (...args) => {
    const json = toJSON(...args);
    for (const row of json.components ?? []) {
      if (row.type !== 1) continue;
      row.components = row.components.map((c) => (c.custom_id === OVERFLOW_SLOT ? menu : c));
    }
    return json;
  };
  return container;
}

// Mensagem enviada quando um staff assume o ticket (botão ou reivindicação automática).
// É UMA mensagem só: a menção do autor fica fora do container, em cima, e o container vem logo abaixo.
// {tempo_atual} vira o horário do Discord (ex: 00:35) e só funciona aqui.
function buildClaimedMessage({ panel, staffId, authorId, timestamp, guildName = "" }) {
  const vars = {
    staff: `<@${staffId}>`,
    user: `<@${authorId}>`,
    server: guildName,
    tempo_atual: `<t:${timestamp}:t>`,
  };

  const container = new ContainerBuilder();
  let added = addTemplate(container, applyVars(panel.claimedMessage, vars));
  added += addTemplate(container, applyVars(panel.claimedFooter, vars));
  // Container não pode ficar vazio
  if (!added) container.addTextDisplayComponents(text(applyVars(DEFAULTS.claimedMessage, vars)));
  if (panel.claimedColor != null) container.setAccentColor(panel.claimedColor);

  return [text(`<@${authorId}>`), container];
}

// Efêmera de sucesso: título, mensagem e cor configuráveis; botão para o ticket opcional, com label editável
function buildTicketCreatedEphemeral(panel, url, vars = {}) {
  const title = applyVars(panel.successTitle, vars);
  const message = applyVars(panel.successMessage, vars);

  const container = new ContainerBuilder();
  addTemplate(container, title);
  addTemplate(container, message);
  // Container não pode ficar vazio: sem texto e sem botão, mantém ao menos o título padrão
  if (isBlank(title) && isBlank(message) && !panel.successButtonEnabled) {
    container.addTextDisplayComponents(text(DEFAULTS.successTitle));
  }
  if (panel.successColor != null) container.setAccentColor(panel.successColor);

  if (panel.successButtonEnabled) {
    const link = new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel((panel.successButtonLabel || "Ir para o ticket").slice(0, 80))
      .setURL(url);
    container.addActionRowComponents(new ActionRowBuilder().addComponents(link));
  }

  return [container];
}

// Aviso de atendimento fechado (fora do horário)
function buildOffHours(panel) {
  const vars = { inicio: panel.hours.start, fim: panel.hours.end };
  const container = new ContainerBuilder();
  addTemplate(container, applyVars(panel.offTitle || DEFAULTS_OFF, vars));
  if (panel.offMessage) addTemplate(container, applyVars(panel.offMessage, vars));
  if (panel.offColor != null) container.setAccentColor(panel.offColor);
  return [container];
}
const DEFAULTS_OFF = "Atendimento fechado agora.";

// Efêmera quando o usuário atingiu o limite de tickets abertos. Título, mensagem e cor configuráveis.
function buildLimitReached(panel, records) {
  const links = records
    .slice(0, 5)
    .map((r) => `• <#${r.threadId}>`)
    .join("\n");

  const vars = { max: panel.maxPerUser };
  const title = applyVars(panel.limitTitle, vars);
  const message = applyVars(panel.limitMessage, vars);

  const container = new ContainerBuilder();
  addTemplate(container, title);
  addTemplate(container, message);
  container.addTextDisplayComponents(text(links));
  if (panel.limitColor != null) container.setAccentColor(panel.limitColor);

  return [container];
}

// Pergunta de confirmação antes de finalizar. Título, mensagem, cor e texto do botão configuráveis.
function buildCloseConfirm(panel, panelId, optionKey) {
  const container = new ContainerBuilder();
  addTemplate(container, panel.closeConfirmTitle);
  addTemplate(container, panel.closeConfirmMessage);
  container
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ticket_closeok:${panelId}:${optionKey}`)
          .setLabel((panel.closeConfirmButtonLabel || "Confirmar").slice(0, 80))
          .setStyle(ButtonStyle.Danger)
      )
    );
  if (panel.closeConfirmColor != null) container.setAccentColor(panel.closeConfirmColor);

  return [container];
}

module.exports = {
  buildTicketPanel,
  buildTicketPanelMessage,
  buildTicketContainer,
  buildClaimedMessage,
  buildTicketCreatedEphemeral,
  buildLimitReached,
  buildOffHours,
  buildCloseConfirm,
};
