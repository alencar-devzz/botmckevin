const { MessageFlags } = require("discord.js");
const { getAccess, getRules, updateAccess, canEditAccess, SYSTEMS } = require("../utils/access");
const { buildAccessPanel, buildAccessSystemPanel } = require("../ui/access");

const DENIED = "Só o dono ou um administrador (que não esteja bloqueado) pode mudar o acesso.";
const DENIED_SYSTEM = "Você está bloqueado neste sistema e não pode mudar o acesso dele.";

const FIELDS = {
  acc_allowroles: "allowRoles",
  acc_allowusers: "allowUsers",
  acc_denyroles: "denyRoles",
  acc_denyusers: "denyUsers",
};

const deny = (interaction, content = DENIED) => {
  const payload = { content, flags: MessageFlags.Ephemeral };
  return interaction.replied || interaction.deferred ? interaction.followUp(payload).catch(() => {}) : interaction.reply(payload).catch(() => {});
};

// Lista de sistemas (uma página)
async function showList(interaction, page = 0) {
  return interaction.update({ components: buildAccessPanel(interaction.guild, await getAccess(interaction.guild.id), page) });
}

// Tela de um sistema, com os selects
async function showSystem(interaction, key, page) {
  const rules = await getRules(interaction.guild.id, key);
  return interaction.update({ components: buildAccessSystemPanel(interaction.guild, key, rules, page) });
}

// Item "Acesso" do menu de três pontos do /menu (main_btn:acesso)
async function openAccessPanel(interaction) {
  if (!(await canEditAccess(interaction.member))) return deny(interaction);
  return showList(interaction, 0);
}

// Botões da tela de Acesso: acc_page:<página> e acc_open:<sistema>:<página>
async function handleAccessButton(interaction) {
  const [action, a, b] = interaction.customId.split(":");
  if (action === "acc_idx") return; // indicador de página (sempre desativado)

  if (!(await canEditAccess(interaction.member))) return deny(interaction);

  if (action === "acc_page") return showList(interaction, Number(a));

  if (action === "acc_open") {
    if (!SYSTEMS[a]) return;
    if (!(await canEditAccess(interaction.member, a))) return deny(interaction, DENIED_SYSTEM);
    return showSystem(interaction, a, Number(b));
  }
}

// Selects de cargos e pessoas de um sistema (podem ficar vazios): acc_<campo>:<sistema>:<página>
async function handleAccessSelect(interaction) {
  const [id, key, page] = interaction.customId.split(":");
  const field = FIELDS[id];
  if (!field || !SYSTEMS[key]) return;
  if (!(await canEditAccess(interaction.member, key))) return deny(interaction, DENIED_SYSTEM);
  const { guild } = interaction;
  const list = (interaction.values ?? []).filter((value) => value !== guild.id); // nunca o @everyone
  await updateAccess(guild.id, key, { [field]: list });
  return showSystem(interaction, key, Number(page));
}

module.exports = { openAccessPanel, handleAccessButton, handleAccessSelect };
