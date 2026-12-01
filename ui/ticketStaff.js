const {
  ContainerBuilder,
  TextDisplayBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  EmbedBuilder,
  MessageFlags,
} = require("discord.js");
const { applyVars, optionEmoji } = require("../utils/ticketSettings");
const { OPTION_FIELDS } = require("../utils/ticketStaff");
const { addTemplate, stripTokens } = require("../utils/ticketTemplate");

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));

// Container nunca pode ficar vazio: se os textos configurados ficaram em branco, usa um texto de reserva
function ensureContent(container, added, fallback) {
  if (!added) container.addTextDisplayComponents(text(fallback));
}

function backRow(panel) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`tstaff_back:${panel.id}`)
      .setLabel(panel.staff.backLabel.slice(0, 80))
      .setStyle(ButtonStyle.Secondary)
  );
}

// Menu efêmero do Painel staff: um container sozinho com o select de ações
// actions = chaves liberadas para a pessoa: mention | add | remove | call
function buildStaffMenu(panel, actions) {
  const s = panel.staff;
  const container = new ContainerBuilder();
  if (panel.staffMenuColor != null) container.setAccentColor(panel.staffMenuColor);

  addTemplate(container, s.menuTitle);
  addTemplate(container, s.menuDescription);

  const select = new StringSelectMenuBuilder()
    .setCustomId(`tstaff_menu:${panel.id}`)
    .setPlaceholder(s.placeholder.slice(0, 150))
    .addOptions(
      actions.map((key) => {
        const name = OPTION_FIELDS[key];
        const option = { label: s[`opt${name}Label`].slice(0, 100), value: key };
        const description = s[`opt${name}Desc`];
        if (description) option.description = description.slice(0, 100);
        const emoji = optionEmoji({ emoji: s[`opt${name}Emoji`] });
        if (emoji) option.emoji = emoji;
        return option;
      })
    );
  container.addActionRowComponents(new ActionRowBuilder().addComponents(select));
  return [container];
}

// Resposta simples (sem permissão, erro, confirmação...) com botão Voltar
function buildStaffNotice(panel, content, { back = true } = {}) {
  const container = new ContainerBuilder();
  if (panel.staffResultColor != null) container.setAccentColor(panel.staffResultColor);
  const added = addTemplate(container, content);
  ensureContent(container, added, "Pronto.");
  // O botão Voltar fica SEMPRE fora do container, numa linha própria logo abaixo dele
  return back ? [container, backRow(panel)] : [container];
}

// Seletor de pessoas para adicionar ao ticket
function buildStaffAddPicker(panel) {
  const s = panel.staff;
  const container = new ContainerBuilder();
  if (panel.staffMenuColor != null) container.setAccentColor(panel.staffMenuColor);
  addTemplate(container, s.addTitle);
  addTemplate(container, s.addDescription);
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`tstaff_add:${panel.id}`)
        .setPlaceholder(s.addPlaceholder.slice(0, 150))
        .setMinValues(1)
        .setMaxValues(10)
    )
  );
  return [container, backRow(panel)];
}

// Seletor das pessoas adicionadas (para remover). members = [{ id, label }]
function buildStaffRemovePicker(panel, members) {
  const s = panel.staff;
  const container = new ContainerBuilder();
  if (panel.staffMenuColor != null) container.setAccentColor(panel.staffMenuColor);
  addTemplate(container, s.removeTitle);
  addTemplate(container, s.removeDescription);
  const list = members.slice(0, 25);
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`tstaff_rem:${panel.id}`)
        .setPlaceholder(s.removePlaceholder.slice(0, 150))
        .setMinValues(1)
        .setMaxValues(list.length)
        .addOptions(
          list.map((m) => ({
            label: String(m.label).slice(0, 100),
            description: `ID ${m.id}`,
            value: m.id,
          }))
        )
    )
  );
  return [container, backRow(panel)];
}

// Resposta com o link da call: o botão de entrar fica no container e o Voltar fora dele
function buildStaffCallResult(panel, content, url) {
  const container = new ContainerBuilder();
  if (panel.staffResultColor != null) container.setAccentColor(panel.staffResultColor);
  ensureContent(container, addTemplate(container, content), "Call pronta.");
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(panel.staff.callButtonLabel.slice(0, 80))
        .setURL(url)
    )
  );
  return [container, backRow(panel)];
}

// Mensagem pública no ticket chamando o autor, no formato escolhido no /menu:
//  v2    -> menção em cima (fora do container, é ela que avisa) + container
//  embed -> menção no conteúdo + embed tradicional
//  text  -> só o texto
// Retorna os campos para o thread.send (o chamador junta allowedMentions: só o autor é pingado).
function buildStaffMentionPayload({ panel, authorId, staffId, message, guildName = "" }) {
  const s = panel.staff;
  const base = { user: `<@${authorId}>`, staff: `<@${staffId}>`, server: guildName };
  const finalMessage = String(message ?? "").trim() || applyVars(s.mentionDefaultMessage, base);
  const rendered = applyVars(s.mentionText, { ...base, message: finalMessage });
  const fallback = `Olá <@${authorId}>\n-# ${finalMessage}`;

  if (s.mentionFormat === "text") {
    return { content: (stripTokens(rendered) || fallback).slice(0, 2000) };
  }

  if (s.mentionFormat === "embed") {
    const embed = new EmbedBuilder().setDescription((stripTokens(rendered) || fallback).slice(0, 4000));
    if (panel.staffMentionColor != null) embed.setColor(panel.staffMentionColor);
    return { content: `<@${authorId}>`, embeds: [embed] };
  }

  const container = new ContainerBuilder();
  if (panel.staffMentionColor != null) container.setAccentColor(panel.staffMentionColor);
  ensureContent(container, addTemplate(container, rendered), fallback);
  return { components: [text(`<@${authorId}>`), container], flags: MessageFlags.IsComponentsV2 };
}

// Aviso público de que a call foi criada
function buildStaffCallAnnounce(panel, vars) {
  const container = new ContainerBuilder();
  if (panel.staffResultColor != null) container.setAccentColor(panel.staffResultColor);
  const added = addTemplate(container, applyVars(panel.staff.callAnnounce, vars));
  return added ? [container] : null;
}

module.exports = {
  buildStaffMenu,
  buildStaffNotice,
  buildStaffAddPicker,
  buildStaffRemovePicker,
  buildStaffCallResult,
  buildStaffMentionPayload,
  buildStaffCallAnnounce,
};
