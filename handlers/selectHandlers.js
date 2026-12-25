const { MessageFlags } = require("discord.js");
const { getGuildConfig } = require("../database/getGuildConfig");
const { openAparencia, handleAparenciaSelect } = require("./aparenciaHandlers");
const { buildComunidadePanel } = require("../ui/comunidade");
const { openPortaria, handlePortariaSelect } = require("./portariaHandlers");
const { buildAutoRolesPanel } = require("../ui/autoroles");
const { handleTicketSelect } = require("./ticketHandlers");
const { handleTicketStaffSelect } = require("./ticketStaffHandlers");
const { openCallPresencePanel, handleCallPresenceSelect } = require("./callPresenceHandlers");
const { handleHelpSelect } = require("./helpHandlers");
const { openBumpPanel, handleBumpSelect } = require("./bumpHandlers");
const { handleAntiRaidSelect, openAntiRaidPanel } = require("./antiRaidHandlers");
const { handleMessageSelect } = require("./mensagemHandlers");
const { handleMetricsSelect } = require("./metricasHandlers");
const { handleDupSelect } = require("./dupCategoriaHandlers");
const { handleUnbanallSelect } = require("./unbanallHandlers");
const { handleSorteioSelect, openSorteioMenu } = require("./sorteioHandlers");
const {
  openInvitesConfigPanel,
  handleInvitesConfigSelect,
} = require("./convitesConfigHandlers");
const { handleTicketConfigSelect, openTicketHome } = require("./ticketConfigHandlers");
const { buildModeracaoPanel } = require("../ui/moderacao");
const { buildGeralPanel } = require("../ui/geral");
const { buildSelfPanel } = require("../ui/self");
const { openLogsPanel, handleLogsSelect } = require("./logsHandlers");
const { openPostsPanel, handlePostsConfigSelect, handlePostSelect } = require("./postsHandlers");
const { openClPanel, handleClConfigSelect } = require("./clHandlers");
const { openAusentesPanel, handleAusentesSelect } = require("./ausentesHandlers");
const { openSpotifyPanel, handleSpotifyConfigSelect } = require("./spotifyConfigHandlers");
const { openNukePanel, handleNukeConfigSelect } = require("./nukeHandlers");
const {
  openCallHubPanel,
  handleCallHubConfigSelect,
  handleCallPanelSelect,
} = require("./callHubHandlers");
const {
  openRoleManagePanel,
  handleRoleManageSelect,
  handleRoleManageConfigSelect,
} = require("./roleManageHandlers");
const { buildOutrosPanel } = require("../ui/outros");
const { buildSistemasPanel } = require("../ui/sistemas");
const { categoryPanel } = require("../utils/categoryPanels");
const { buildMessageHome } = require("../ui/mensagemPanels");
const { gateSystem } = require("../utils/access");

// Abre uma opção do menu principal. Usado pelo resultado da busca e pelos botões cat:sistemas:open:*.
async function openMainOption(interaction, value) {
  // Se já estamos numa mensagem efêmera (o /menu é efêmero), edita no lugar.
  const alreadyEphemeral = Boolean(interaction.message?.flags?.has(MessageFlags.Ephemeral));
  const respond = (components) =>
    alreadyEphemeral
      ? interaction.update({ components })
      : interaction.reply({ components, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });

  if (value === "aparencia") {
    if (!(await gateSystem(interaction, "aparencia"))) return;
    return openAparencia(interaction);
  }
  if (value === "geral") {
    return respond(await categoryPanel("geral", interaction.guildId));
  }
  if (value === "comunidade") {
    return respond(await categoryPanel("comunidade", interaction.guildId));
  }
  if (value === "moderacao") {
    return respond(await categoryPanel("moderacao", interaction.guildId));
  }
  if (value === "self") {
    return respond(await categoryPanel("self", interaction.guildId));
  }
  if (value === "outros") {
    return respond(await categoryPanel("outros", interaction.guildId));
  }
}

// Opções da categoria Moderação (busca e cat:moderacao:open:*)
async function openModeracaoOption(interaction, value) {
  // Sem acesso: o aviso sai já no botão da engrenagem e a tela do sistema não abre ("cargos" e "protecao" se checam sozinhos)
  if (!(await gateSystem(interaction, value))) return;
  if (value === "tickets") {
    return openTicketHome(interaction);
  }
  if (value === "cargos") {
    return openRoleManagePanel(interaction);
  }
  if (value === "nuke") {
    return openNukePanel(interaction);
  }
  if (value === "bump") {
    return openBumpPanel(interaction);
  }
  if (value === "protecao") {
    return openAntiRaidPanel(interaction);
  }
}

// Opções da categoria Self (busca e cat:self:open:*). Ainda sem sistemas.
const {
  handleBioPanelButton: _bpBtn,
  handleBioPanelSelect: _bpSel,
  handleBioPanelModal: _bpMdl,
} = require("./bioPanelHandlers");
const { handleTagPanelSelect: _tpSel } = require("./tagPanelHandlers");
const { getPanels: getTagPanels, isEnabled: isTagEnabled } = require("../utils/tagPanel/store");
const { buildTagPanelHome } = require("../ui/tagPanel/tagPanelConfig");
const { getPanels, getToken, isEnabled: isBioEnabled, getAutoInvite } = require("../utils/bioPanel/store");
const { buildBioPanelHome } = require("../ui/bioPanel/bioPanelConfig");

async function openSelfOption(interaction, value) {
  if (!(await gateSystem(interaction, value))) return;
  if (value === "bio_panel") {
    const { guildId } = interaction;
    const [panels, hasToken, bioEnabled, autoInvite] = await Promise.all([
      getPanels(guildId),
      getToken(guildId).then((t) => t !== null),
      isBioEnabled(guildId),
      getAutoInvite(guildId),
    ]);
    const payload = {
      components: buildBioPanelHome(panels, hasToken, bioEnabled, autoInvite),
      flags: require("discord.js").MessageFlags.IsComponentsV2,
    };
    // editReply suporta tanto update() direto quanto deferUpdate() automático do safeInteraction
    if (interaction.deferred) return interaction.editReply(payload);
    return interaction.update(payload).catch(() => interaction.editReply(payload));
  }
  if (value === "tag_panel") {
    const { guildId } = interaction;
    const [panels, enabled] = await Promise.all([getTagPanels(guildId), isTagEnabled(guildId)]);
    const payload = {
      components: buildTagPanelHome(panels, enabled),
      flags: require("discord.js").MessageFlags.IsComponentsV2,
    };
    if (interaction.deferred) return interaction.editReply(payload);
    return interaction.update(payload).catch(() => interaction.editReply(payload));
  }
}

// Opções da categoria Geral (busca e cat:geral:open:*)
async function openGeralOption(interaction, value) {
  if (!(await gateSystem(interaction, value))) return;
  if (value === "logs") {
    return openLogsPanel(interaction);
  }
  if (value === "portaria") {
    return openPortaria(interaction);
  }
  if (value === "autoroles") {
    const config = await getGuildConfig(interaction.guild.id);
    return interaction.update({ components: buildAutoRolesPanel(config), allowedMentions: { parse: [] } });
  }
  if (value === "convites") {
    return openInvitesConfigPanel(interaction);
  }
}

// Opções da categoria Comunidade e interação (busca e cat:comunidade:open:*)
async function openComunidadeOption(interaction, value) {
  if (!(await gateSystem(interaction, value))) return;
  if (value === "emojis") {
    return require("./emojisMenuHandlers").openEmojis(interaction);
  }
  if (value === "figurinhas") {
    return require("./figurinhasMenuHandlers").openFigurinhas(interaction);
  }
  if (value === "posts") {
    return openPostsPanel(interaction);
  }
  if (value === "calls") {
    return openCallHubPanel(interaction);
  }
  if (value === "cl") {
    return openClPanel(interaction);
  }
  if (value === "spotify") {
    return openSpotifyPanel(interaction);
  }
  if (value === "ausentes") {
    return openAusentesPanel(interaction);
  }
}

// Opções da categoria Outros (busca e cat:outros:open:*)
async function openOutrosOption(interaction, value) {
  if (!(await gateSystem(interaction, value))) return;
  if (value === "msg") {
    return require("./mensagemHandlers").showMenuHome(interaction);
  }
  if (value === "sorteios") {
    return openSorteioMenu(interaction);
  }
  if (value === "presencaCall") {
    return openCallPresencePanel(interaction);
  }
}

// Abre um sistema pela chave "grupo:valor" (ex.: "moderacao:tickets"). Usado pelo resultado da busca
// e pela busca que leva direto ao sistema.
async function openSystem(interaction, key) {
  const [group, value] = String(key).split(":");
  if (group === "main") return openMainOption(interaction, value);
  if (group === "sistemas") return openMainOption(interaction, value);
  if (group === "geral") return openGeralOption(interaction, value);
  if (group === "moderacao") return openModeracaoOption(interaction, value);
  if (group === "comunidade") return openComunidadeOption(interaction, value);
  if (group === "self") return openSelfOption(interaction, value);
  if (group === "outros") return openOutrosOption(interaction, value);
}

async function handleSelect(interaction) {
  const { customId, values } = interaction;

  // /menu: selects dos grupos da 1ª tela (o valor é "grupo:sistema", como na busca)
  if (customId.startsWith("main_sys:")) {
    return openSystem(interaction, values[0]);
  }

  // /menu: sistema Emojis
  if (customId.startsWith("emos:")) {
    return require("./emojisMenuHandlers").handleEmos(interaction);
  }

  // /menu: sistema Figurinhas
  if (customId.startsWith("figs:")) {
    return require("./figurinhasMenuHandlers").handleFigs(interaction);
  }

  // Cargos por perfil (navegação, cargos e canal)
  if (customId.startsWith("bp_panel:")) {
    return _bpSel(interaction);
  }

  // Cargos por tag (navegação, cargos e canal)
  if (customId.startsWith("tp_panel:")) {
    return _tpSel(interaction);
  }

  // Central de ajuda (comando /help)
  if (customId.startsWith("help:")) {
    return handleHelpSelect(interaction);
  }

  // Painel do comando metricas
  if (customId.startsWith("met:")) {
    return handleMetricsSelect(interaction);
  }

  // Painel do comando /sorteio
  if (customId.startsWith("sr:")) {
    return handleSorteioSelect(interaction);
  }

  // Painel do comando unbanall
  if (customId.startsWith("uba:")) {
    return handleUnbanallSelect(interaction);
  }

  // Painel do comando /duplicar-categoria
  if (customId.startsWith("dup:")) {
    return handleDupSelect(interaction);
  }

  // Painel do Anti-Raid (comando painelps)
  if (customId.startsWith("ar:")) {
    return handleAntiRaidSelect(interaction);
  }

  // Criador de mensagens (comando mensagem)
  if (customId.startsWith("msg:")) {
    return handleMessageSelect(interaction);
  }

  // Calls temporárias: configuração no /menu e seletores do painel da call
  if (customId.startsWith("chcfg_")) {
    return handleCallHubConfigSelect(interaction);
  }

  if (customId.startsWith("cpn_")) {
    return handleCallPanelSelect(interaction);
  }

  // Painel do comando groles e a configuração dele no /menu
  if (customId.startsWith("grl:")) {
    return handleRoleManageSelect(interaction);
  }

  if (customId.startsWith("rmcfg_")) {
    return handleRoleManageConfigSelect(interaction);
  }

  // Bump reminder (/menu > Moderação)
  if (customId.startsWith("bumpcfg_")) {
    return handleBumpSelect(interaction);
  }

  // Configuração do comando /convites no /menu
  if (customId.startsWith("invcfg_")) {
    return handleInvitesConfigSelect(interaction);
  }

  // Configuração do comando cl no /menu
  if (customId.startsWith("clcfg_")) {
    return handleClConfigSelect(interaction);
  }

  // Canal de ausentes (canal de voz AFK) no /menu
  if (customId.startsWith("ausentes_")) {
    return handleAusentesSelect(interaction);
  }

  // Configuração do comando spotify no /menu
  if (customId.startsWith("sptcfg_")) {
    return handleSpotifyConfigSelect(interaction);
  }

  // Acesso ao Sistema de proteção e ao Gerenciamento de cargos (/menu > menu de três pontos)
  if (customId.startsWith("acc_")) {
    return require("./accessHandlers").handleAccessSelect(interaction);
  }

  // Configuração do comando nnuke no /menu
  if (customId.startsWith("nukecfg_")) {
    return handleNukeConfigSelect(interaction);
  }

  // Presença em call (/menu > Outros): call principal do bot e rotação de status
  if (customId.startsWith("pcall_")) {
    return handleCallPresenceSelect(interaction);
  }

  if (customId.startsWith("tcfg_")) {
    return handleTicketConfigSelect(interaction);
  }

  // Painel público de tickets (select do painel novo ou de mensagens antigas)
  if (customId.startsWith("ticket_")) {
    return handleTicketSelect(interaction);
  }

  // Painel staff dentro do ticket (menu de ações, adicionar e remover pessoas)
  if (customId.startsWith("tstaff_")) {
    return handleTicketStaffSelect(interaction);
  }

  if (customId.startsWith("apar_")) {
    return handleAparenciaSelect(interaction);
  }

  if (customId.startsWith("port_")) {
    return handlePortariaSelect(interaction);
  }

  if (customId.startsWith("logs_")) {
    return handleLogsSelect(interaction);
  }

  if (customId.startsWith("pcfg_")) {
    return handlePostsConfigSelect(interaction);
  }

  if (customId.startsWith("post_")) {
    return handlePostSelect(interaction);
  }

  switch (customId) {
    // Resultado da busca do /menu: o valor é "grupo:sistema" (ex.: "comunidade:portaria")
    case "menu_search_pick": {
      return openSystem(interaction, values[0]);
    }

    case "moderacao_menu": {
      return openModeracaoOption(interaction, values[0]);
    }

    case "comunidade_menu": {
      return openComunidadeOption(interaction, values[0]);
    }

    case "autoroles_select": {
      const config = await getGuildConfig(interaction.guild.id);
      config.autoRoles = values; // até 5 ids de cargo
      await config.save();
      return interaction.update({ components: buildAutoRolesPanel(config), allowedMentions: { parse: [] } });
    }

    default:
      return;
  }
}

module.exports = { handleSelect, openSystem, openMainOption, openModeracaoOption, openSelfOption, openGeralOption, openComunidadeOption, openOutrosOption };
