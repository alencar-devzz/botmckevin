const { MessageFlags } = require("discord.js");
const { buildHome, buildDetail, buildSearchModal, buildSearchResults, ORIGIN_SEARCH } = require("../ui/help");
const { collectHelp } = require("../utils/helpRegistry");

// Monta a tela inicial do /help para quem interagiu. A lista é recalculada a cada clique,
// então comandos novos aparecem sozinhos e cada pessoa só vê o que pode usar.
async function renderHome(interaction, { open = null } = {}) {
  const data = await collectHelp(interaction);
  return buildHome({ prefix: data.prefix, commands: data.commands, categories: data.categories, open });
}

// customId: help:cmd:<categoria ou ~>:<parte>   (valor = comando escolhido)
async function handleHelpSelect(interaction) {
  const [, kind, origin] = interaction.customId.split(":");
  if (kind !== "cmd") return interaction.deferUpdate().catch(() => {});

  const data = await collectHelp(interaction);
  const entry = data.commands.find((c) => c.key === interaction.values?.[0]);
  if (!entry) {
    // comando removido (ou sem permissão) desde que a lista foi aberta: volta para o início
    return interaction.update({ components: await renderHome(interaction) });
  }
  return interaction.update({
    components: buildDetail({ prefix: data.prefix, entry, categories: data.categories, from: origin || null }),
  });
}

// customId: help:home:<categoria> · help:search · help:noop (e os antigos help:nav / help:det)
async function handleHelpButton(interaction) {
  const [, kind, slug] = interaction.customId.split(":");

  if (kind === "search") return interaction.showModal(buildSearchModal());

  if (kind === "home") {
    return interaction.update({ components: await renderHome(interaction, { open: slug && slug !== ORIGIN_SEARCH ? slug : null }) });
  }

  // mensagens antigas (botões nav/det da versão anterior): volta para o início
  if (kind === "nav" || kind === "det") {
    return interaction.update({ components: await renderHome(interaction) });
  }

  return interaction.deferUpdate().catch(() => {});
}

// Modal de pesquisa (help:q)
async function handleHelpModal(interaction) {
  const query = interaction.fields.getTextInputValue("query").trim();
  const data = await collectHelp(interaction);
  const components = buildSearchResults({ prefix: data.prefix, commands: data.commands, query });

  if (interaction.isFromMessage?.()) return interaction.update({ components });
  return interaction.reply({ components, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

module.exports = { renderHome, handleHelpSelect, handleHelpButton, handleHelpModal };
