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
const { ACTIONS, OPTION_FIELDS, OPTION_TOGGLES } = require("../utils/ticketStaff");
const { addTemplate, stripTokens } = require("../utils/ticketTemplate");

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));

// Container nunca pode ficar vazio: se os textos configurados ficaram em branco, usa um texto de reserva
function ensureContent(container, added, fallback) {
  if (!added) container.addTextDisplayComponents(text(fallback));
}

// Menu de três pontos (Overflow Menu, tipo 25) do Painel staff. Fica na última posição dos botões do ticket,
// SEM label (o componente não aceita texto: o Discord desenha só os três pontos).
// Cada item (tipo 26) manda uma interação com custom_id `tstaff_act:<painel>:<ação>`.
// O discord.js 14 ainda não tem builder para ele, então o JSON é montado na mão (veja ui/ticket.js).
const OVERFLOW_MENU_TYPE = 25;
const MENU_ACTION_ITEM_TYPE = 26;

function staffMenuItem(panel, key) {
  const s = panel.staff;
  const name = OPTION_FIELDS[key];
  const item = {
    type: MENU_ACTION_ITEM_TYPE,
    custom_id: `tstaff_act:${panel.id}:${key}`,
    label: s[`opt${name}Label`].slice(0, 80), // item: 1-80 caracteres
    style: 1, // 1 = padrão (2 = perigo, 3 = link)
  };
  const description = s[`opt${name}Desc`];
  if (description) item.description = description.slice(0, 100);
  const emoji = optionEmoji({ emoji: s[`opt${name}Emoji`] });
  if (emoji) item.emoji = typeof emoji === "string" ? { name: emoji } : emoji;
  return item;
}

// JSON do menu de três pontos com as opções LIGADAS no /menu (null se não sobrar nenhuma).
// O menu fica na mensagem pública: quem não pode usar uma opção recebe o aviso de "sem permissão" ao clicar.
function buildStaffOverflowMenuJSON(panel) {
  const items = ACTIONS.filter((key) => panel.staff[OPTION_TOGGLES[key]]).map((key) => staffMenuItem(panel, key));
  if (!items.length) return null;
  return { type: OVERFLOW_MENU_TYPE, groups: [{ components: items }] };
}

// Mensagens antigas ainda têm o botão "Painel staff" (tstaff_open). Ao clicar nele, a pessoa recebe os mesmos itens
// em botões (efêmero), para o botão antigo não ficar quebrado até o ticket ser finalizado.
function buildStaffLegacyMenu(panel, actions) {
  const container = new ContainerBuilder();
  if (panel.staffMenuColor != null) container.setAccentColor(panel.staffMenuColor);
  container.addTextDisplayComponents(text("## Painel staff\n-# Escolha uma ação para gerenciar este ticket."));
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      actions.map((key) => {
        const name = OPTION_FIELDS[key];
        const button = new ButtonBuilder()
          .setCustomId(`tstaff_act:${panel.id}:${key}`)
          .setLabel(panel.staff[`opt${name}Label`].slice(0, 80))
          .setStyle(ButtonStyle.Secondary);
        const emoji = optionEmoji({ emoji: panel.staff[`opt${name}Emoji`] });
        if (emoji) button.setEmoji(emoji);
        return button;
      })
    )
  );
  return [container];
}

// Resposta simples (sem permissão, erro, confirmação...)
function buildStaffNotice(panel, content) {
  const container = new ContainerBuilder();
  if (panel.staffResultColor != null) container.setAccentColor(panel.staffResultColor);
  const added = addTemplate(container, content);
  ensureContent(container, added, "Pronto.");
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
  return [container];
}

// Resposta com o link da call: o botão de entrar fica no container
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
  return [container];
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
  buildStaffOverflowMenuJSON,
  buildStaffLegacyMenu,
  buildStaffNotice,
  buildStaffAddPicker,
  buildStaffRemovePicker,
  buildStaffCallResult,
  buildStaffMentionPayload,
  buildStaffCallAnnounce,
};
