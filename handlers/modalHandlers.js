const { MessageFlags } = require("discord.js");
const { handlePortariaModal } = require("./portariaHandlers");
const { handleTicketConfigModal } = require("./ticketConfigHandlers");
const { handleAparenciaModal } = require("./aparenciaHandlers");
const { handleTicketModal } = require("./ticketHandlers");
const { handleTicketStaffModal } = require("./ticketStaffHandlers");
const { handlePostModal, handlePostsConfigModal } = require("./postsHandlers");
const { handleClConfigModal } = require("./clHandlers");
const { handleAusentesModal } = require("./ausentesHandlers");
const { handleCallPresenceModal } = require("./callPresenceHandlers");
const { handleSpotifyConfigModal } = require("./spotifyConfigHandlers");
const { handleNukeConfigModal } = require("./nukeHandlers");
const { handleRoleManageModal, handleRoleManageConfigModal } = require("./roleManageHandlers");
const { handleBumpModal } = require("./bumpHandlers");
const { handleAntiLinkModal } = require("./antiLinkHandlers");
const { handleMessageModal } = require("./mensagemHandlers");
const { handleDupModal } = require("./dupCategoriaHandlers");
const { handleSearchModal } = require("./menuSearchHandlers");
const { handleHelpModal } = require("./helpHandlers");
const { handleSorteioModal } = require("./sorteioHandlers");
const { handleFigModal } = require("./figurinhaHandlers");
const { handleInvitesConfigModal } = require("./convitesConfigHandlers");
const { handleUnbanallModal } = require("./unbanallHandlers");
const { handleBioPanelModal } = require("./bioPanelHandlers");
const { handleTagPanelModal } = require("./tagPanelHandlers");

const { handleCallHubConfigModal, handleCallPanelModal } = require("./callHubHandlers");

async function handleModal(interaction) {
  const { customId } = interaction;

  // /menu: sistema Figurinhas
  if (customId.startsWith("figs:")) {
    return require("./figurinhasMenuHandlers").handleFigs(interaction);
  }

  // Painel do comando n!fig (adicionar, importar e renomear figurinhas)
  if (customId.startsWith("fig:m:")) {
    return handleFigModal(interaction);
  }

  // /help: pesquisa de comandos
  if (customId === "help:q") {
    return handleHelpModal(interaction);
  }

  // /menu: busca de sistemas
  if (customId === "menu_search_modal") {
    return handleSearchModal(interaction);
  }

  // Anti-link (listas de domínios, servidores parceiros e mensagem do aviso)
  if (customId.startsWith("ar:al:modal:")) {
    return handleAntiLinkModal(interaction);
  }

  // Comando /sorteio
  if (customId.startsWith("sr:m:")) {
    return handleSorteioModal(interaction);
  }

  // Painel do comando unbanall (banir pessoas e buscar banidos)
  if (customId.startsWith("uba:m:")) {
    return handleUnbanallModal(interaction);
  }

  // Painel do comando /duplicar-categoria (nome da cópia)
  if (customId.startsWith("dup:")) {
    return handleDupModal(interaction);
  }

  // Cargos por perfil (token, texto, mídia, botões, padrões e respostas)
  if (customId.startsWith("bp_modal:")) {
    return handleBioPanelModal(interaction);
  }

  // Cargos por tag (texto, mídia, botões e respostas)
  if (customId.startsWith("tp_modal:")) {
    return handleTagPanelModal(interaction);
  }

  // Criador de mensagens (comando mensagem)
  if (customId.startsWith("msg:modal:")) {
    return handleMessageModal(interaction);
  }

  if (customId.startsWith("chcfg_modal:")) {
    return handleCallHubConfigModal(interaction);
  }

  if (customId.startsWith("cpn_modal:")) {
    return handleCallPanelModal(interaction);
  }

  if (customId.startsWith("grl_modal:")) {
    return handleRoleManageModal(interaction);
  }

  if (customId.startsWith("rmcfg_modal:")) {
    return handleRoleManageConfigModal(interaction);
  }

  if (customId.startsWith("bumpcfg_modal:")) {
    return handleBumpModal(interaction);
  }

  if (customId.startsWith("clcfg_modal:")) {
    return handleClConfigModal(interaction);
  }

  if (customId.startsWith("ausentes_modal:")) {
    return handleAusentesModal(interaction);
  }

  if (customId.startsWith("pcall_modal:")) {
    return handleCallPresenceModal(interaction);
  }

  if (customId.startsWith("invcfg_modal:")) {
    return handleInvitesConfigModal(interaction);
  }

  if (customId.startsWith("sptcfg_modal:")) {
    return handleSpotifyConfigModal(interaction);
  }

  if (customId.startsWith("nukecfg_modal:")) {
    return handleNukeConfigModal(interaction);
  }

  if (customId.startsWith("tcfg_modal_")) {
    return handleTicketConfigModal(interaction);
  }

  if (customId.startsWith("apar_modal_")) {
    return handleAparenciaModal(interaction);
  }

  if (customId.startsWith("ticket_reason:")) {
    return handleTicketModal(interaction);
  }

  // Painel staff: recado ao mencionar o autor
  if (customId.startsWith("tstaff_modal:")) {
    return handleTicketStaffModal(interaction);
  }

  if (customId.startsWith("pcfg_modal:")) {
    return handlePostsConfigModal(interaction);
  }

  if (customId.startsWith("port_modal:")) {
    return handlePortariaModal(interaction);
  }

  if (customId.startsWith("post_modal:")) {
    return handlePostModal(interaction);
  }

  return;
}

module.exports = { handleModal };
