const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require("discord.js");
const { applyVars, optionEmoji } = require("../utils/ticketSettings");
const { OPTION_FIELDS } = require("../utils/ticketStaff");
const { addTemplate } = require("../utils/ticketTemplate");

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
  if (back) {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addActionRowComponents(backRow(panel));
  }
  return [container];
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
  container.addSeparatorComponents(new SeparatorBuilder());
  container.addActionRowComponents(backRow(panel));
  return [container];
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
  container.addSeparatorComponents(new SeparatorBuilder());
  container.addActionRowComponents(backRow(panel));
  return [container];
}

// Resposta com o link da call (botão de entrar + voltar)
function buildStaffCallResult(panel, content, url) {
  const container = new ContainerBuilder();
  if (panel.staffResultColor != null) container.setAccentColor(panel.staffResultColor);
  ensureContent(container, addTemplate(container, content), "Call pronta.");
  container.addSeparatorComponents(new SeparatorBuilder());
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(panel.staff.callButtonLabel.slice(0, 80))
        .setURL(url),
      new ButtonBuilder()
        .setCustomId(`tstaff_back:${panel.id}`)
        .setLabel(panel.staff.backLabel.slice(0, 80))
        .setStyle(ButtonStyle.Secondary)
    )
  );
  return [container];
}

// Mensagem pública no ticket chamando o autor: menção em cima (fora do container, é ela que avisa) + container
function buildStaffMentionMessage({ panel, authorId, staffId, message, guildName = "" }) {
  const s = panel.staff;
  const base = { user: `<@${authorId}>`, staff: `<@${staffId}>`, server: guildName };
  const finalMessage = String(message ?? "").trim() || applyVars(s.mentionDefaultMessage, base);

  const container = new ContainerBuilder();
  if (panel.staffMentionColor != null) container.setAccentColor(panel.staffMentionColor);
  const added = addTemplate(container, applyVars(s.mentionText, { ...base, message: finalMessage }));
  ensureContent(container, added, `Olá <@${authorId}>\n-# ${finalMessage}`);

  return [text(`<@${authorId}>`), container];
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
  buildStaffMentionMessage,
  buildStaffCallAnnounce,
};
