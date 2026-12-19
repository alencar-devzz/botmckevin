const { MessageFlags } = require("discord.js");
const { getAccess, updateAccess, canEditAccess } = require("../utils/access");
const { buildAccessPanel } = require("../ui/access");

const DENIED = "Só o dono ou um administrador (que não esteja bloqueado) pode mudar o acesso.";

const FIELDS = {
  acc_allowroles: "allowRoles",
  acc_allowusers: "allowUsers",
  acc_denyroles: "denyRoles",
  acc_denyusers: "denyUsers",
};

const deny = (interaction) => {
  const payload = { content: DENIED, flags: MessageFlags.Ephemeral };
  return interaction.replied || interaction.deferred ? interaction.followUp(payload).catch(() => {}) : interaction.reply(payload).catch(() => {});
};

// Item "Acesso" do menu de três pontos do /menu (main_btn:acesso)
async function openAccessPanel(interaction) {
  if (!(await canEditAccess(interaction.member))) return deny(interaction);
  return interaction.update({ components: buildAccessPanel(interaction.guild, await getAccess(interaction.guild.id)) });
}

// Selects de cargos e pessoas (podem ficar vazios)
async function handleAccessSelect(interaction) {
  if (!(await canEditAccess(interaction.member))) return deny(interaction);
  const field = FIELDS[interaction.customId];
  if (!field) return;
  const { guild } = interaction;
  const list = (interaction.values ?? []).filter((id) => id !== guild.id); // nunca o @everyone
  const cfg = await updateAccess(guild.id, { [field]: list });
  return interaction.update({ components: buildAccessPanel(guild, cfg) });
}

module.exports = { openAccessPanel, handleAccessSelect };
