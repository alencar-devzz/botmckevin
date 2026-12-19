const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
} = require("discord.js");
const { crumbLine } = require("./breadcrumb");

// Tela "Acesso" (/menu > menu de três pontos): quem pode configurar os sistemas do /menu.
const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const inRow = (component) => new ActionRowBuilder().addComponents(component);

function roleSelect(customId, placeholder, guild, selected) {
  const select = new RoleSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25);
  const defaults = selected.filter((id) => guild.roles.cache.has(id)).slice(0, 25);
  if (defaults.length) select.setDefaultRoles(...defaults);
  return inRow(select);
}

function userSelect(customId, placeholder, selected) {
  const select = new UserSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25);
  if (selected.length) select.setDefaultUsers(...selected.slice(0, 25));
  return inRow(select);
}

function buildAccessPanel(guild, cfg) {
  const header = new ContainerBuilder()
    .addTextDisplayComponents(text(`### Acesso aos sistemas\n${crumbLine(["Acesso"])}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("-# Vale para **todos os sistemas** do /menu (proteção, cargos, aparência, logs, portaria, tickets, sorteios e os demais). O dono do servidor sempre pode, e os administradores também, a menos que estejam bloqueados.")
    );

  const allowed = new ContainerBuilder()
    .addTextDisplayComponents(text("### Liberados\n-# Podem configurar mesmo sem ser administradores."))
    .addTextDisplayComponents(text("**Cargos liberados**"))
    .addActionRowComponents(roleSelect("acc_allowroles", "Selecione os cargos...", guild, cfg.allowRoles))
    .addTextDisplayComponents(text("**Pessoas liberadas**"))
    .addActionRowComponents(userSelect("acc_allowusers", "Selecione as pessoas...", cfg.allowUsers));

  const blocked = new ContainerBuilder()
    .addTextDisplayComponents(text("### Bloqueados\n-# O bloqueio vale mais que as liberações e que o cargo de Administrador."))
    .addTextDisplayComponents(text("**Cargos bloqueados**"))
    .addActionRowComponents(roleSelect("acc_denyroles", "Selecione os cargos...", guild, cfg.denyRoles))
    .addTextDisplayComponents(text("**Pessoas bloqueadas**"))
    .addActionRowComponents(userSelect("acc_denyusers", "Selecione as pessoas...", cfg.denyUsers));

  const back = inRow(new ButtonBuilder().setCustomId("back_main").setLabel("Voltar").setStyle(ButtonStyle.Secondary));
  return [header, allowed, blocked, back];
}

module.exports = { buildAccessPanel };
