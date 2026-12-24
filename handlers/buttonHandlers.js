const { MessageFlags } = require("discord.js");
const { buildMainMenu } = require("../ui/mainMenu");
const { getPrefix } = require("../utils/getPrefix");
const { openSearchModal } = require("./menuSearchHandlers");
const { rememberCategoryPage, recallCategoryPage } = require("../utils/menuSession");
const { buildComunidadePanel } = require("../ui/comunidade");
const { buildModeracaoPanel } = require("../ui/moderacao");
const { buildGeralPanel, GERAL_OPCOES } = require("../ui/geral");
const { buildSelfPanel, SELF_OPCOES } = require("../ui/self");
const {
  handleBioPanelButton,
  handleBioPanelVerify,
} = require("./bioPanelHandlers");
const { handleTagPanelButton, handleTagPanelVerify } = require("./tagPanelHandlers");
const { buildOutrosPanel } = require("../ui/outros");
const { buildSistemasPanel } = require("../ui/sistemas");
const { categoryPanel } = require("../utils/categoryPanels");
const { buildMessageHome } = require("../ui/mensagemPanels");
const { handlePortariaButton } = require("./portariaHandlers");
const { handleAparenciaButton } = require("./aparenciaHandlers");
const { handleLogsButton } = require("./logsHandlers");
const { handlePostsConfigButton, handlePostButton } = require("./postsHandlers");
const { handleTicketButton } = require("./ticketHandlers");
const { handleTicketStaffButton } = require("./ticketStaffHandlers");
const { handleRegrasButton } = require("./regrasHandlers");
const { handleBoosterButton } = require("./boosterHandlers");
const { handleModerationButton } = require("./moderationHandlers");
const { handleCallPresenceButton } = require("./callPresenceHandlers");
const { handleHelpButton } = require("./helpHandlers");
const { handleTicketConfigButton } = require("./ticketConfigHandlers");
const { handleClConfigButton } = require("./clHandlers");
const { handleAusentesButton } = require("./ausentesHandlers");
const { handleAutoRolesButton } = require("./autorolesHandlers");
const { handleSpotifyConfigButton } = require("./spotifyConfigHandlers");
const { handleNukeConfigButton } = require("./nukeHandlers");
const { handleRoleManageButton, handleRoleManageConfigButton } = require("./roleManageHandlers");
const { handleBumpButton } = require("./bumpHandlers");
const { handleAntiRaidButton } = require("./antiRaidHandlers");
const { handleMessageButton } = require("./mensagemHandlers");
const { handleMetricsButton } = require("./metricasHandlers");
const { handleSpotifyButton } = require("./spotifyHandlers");
const { handleDupButton } = require("./dupCategoriaHandlers");
const { handleEmojiButton } = require("./addEmojiHandlers");
const { handleFigButton } = require("./figurinhaHandlers");
const { handleSorteioButton } = require("./sorteioHandlers");
const { handleInvitesConfigButton } = require("./convitesConfigHandlers");
const { handleUnbanallButton } = require("./unbanallHandlers");

const {
  handleCallHubConfigButton,
  handleCallPanelButton,
} = require("./callHubHandlers");

async function handleButton(interaction) {
  const { customId } = interaction;

  // Painel do comando n!fig (figurinhas)
  if (customId.startsWith("fig:")) {
    return handleFigButton(interaction);
  }

  // Central de ajuda (comando /help)
  if (customId.startsWith("help:")) {
    return handleHelpButton(interaction);
  }

  // Painel do comando /sorteio e botões dos sorteios publicados
  if (customId.startsWith("sr:")) {
    return handleSorteioButton(interaction);
  }

  // Painel do comando unbanall (desbanimento em massa)
  if (customId.startsWith("uba:")) {
    return handleUnbanallButton(interaction);
  }

  // Painel do comando /duplicar-categoria
  if (customId.startsWith("dup:")) {
    return handleDupButton(interaction);
  }

  // Painel do comando /addemoji
  if (customId.startsWith("emj:")) {
    return handleEmojiButton(interaction);
  }

  // Card do comando spotify
  if (customId.startsWith("spt:")) {
    return handleSpotifyButton(interaction);
  }

  // Painel do comando metricas
  if (customId.startsWith("met:")) {
    return handleMetricsButton(interaction);
  }

  // Painel do Anti-Raid (comando painelps)
  if (customId.startsWith("ar:")) {
    return handleAntiRaidButton(interaction);
  }

  // Criador de mensagens (comando mensagem), inclusive os botões decorativos das mensagens publicadas
  if (customId.startsWith("msg:")) {
    return handleMessageButton(interaction);
  }

  // Calls temporárias: configuração no /menu e botões do painel da call
  if (customId.startsWith("chcfg_")) {
    return handleCallHubConfigButton(interaction);
  }

  if (customId.startsWith("cpn_")) {
    return handleCallPanelButton(interaction);
  }

  // Painel do comando groles e a configuração dele no /menu
  if (customId.startsWith("grl:")) {
    return handleRoleManageButton(interaction);
  }

  if (customId.startsWith("rmcfg_")) {
    return handleRoleManageConfigButton(interaction);
  }

  // Bump reminder (/menu > Moderação)
  if (customId.startsWith("bumpcfg_")) {
    return handleBumpButton(interaction);
  }

  // Auto-roles (ativar/desativar) no /menu
  if (customId === "autoroles_toggle") {
    return handleAutoRolesButton(interaction);
  }

  // Configuração do comando cl no /menu
  if (customId.startsWith("clcfg_")) {
    return handleClConfigButton(interaction);
  }

  // Canal de ausentes (canal de voz AFK) no /menu
  if (customId.startsWith("ausentes_")) {
    return handleAusentesButton(interaction);
  }

  // Configuração do comando /convites no /menu
  if (customId.startsWith("invcfg_")) {
    return handleInvitesConfigButton(interaction);
  }

  // Configuração do comando spotify no /menu
  if (customId.startsWith("sptcfg_")) {
    return handleSpotifyConfigButton(interaction);
  }

  // Configuração do comando nnuke no /menu
  if (customId.startsWith("nukecfg_")) {
    return handleNukeConfigButton(interaction);
  }

  if (customId.startsWith("ticket_")) {
    return handleTicketButton(interaction);
  }

  // Painel staff dentro do ticket (botão cinza que aparece depois de assumir)
  if (customId.startsWith("tstaff_")) {
    return handleTicketStaffButton(interaction);
  }

  if (customId.startsWith("regras_")) {
    return handleRegrasButton(interaction);
  }

  if (customId.startsWith("booster_")) {
    return handleBoosterButton(interaction);
  }

  // Presença em call (/menu > Outros): bot na call e rotação de status
  if (customId.startsWith("pcall_")) {
    return handleCallPresenceButton(interaction);
  }

  if (customId.startsWith("tcfg_")) {
    return handleTicketConfigButton(interaction);
  }

  if (customId.startsWith("apar_")) {
    return handleAparenciaButton(interaction);
  }

  if (customId.startsWith("port_")) {
    return handlePortariaButton(interaction);
  }

  if (customId.startsWith("logs_")) {
    return handleLogsButton(interaction);
  }

  if (customId.startsWith("pcfg_")) {
    return handlePostsConfigButton(interaction);
  }

  if (customId.startsWith("post_")) {
    return handlePostButton(interaction);
  }

  if (customId === "mod_confirm" || customId === "mod_cancel") {
    return handleModerationButton(interaction);
  }

  // /menu > Acesso: páginas da lista e botão "Configurar acesso" de cada sistema
  if (customId.startsWith("acc_")) {
    return require("./accessHandlers").handleAccessButton(interaction);
  }

  // /menu: botões do menu principal (Sistemas / Outros)
  if (customId.startsWith("main_btn:")) {
    const btn = customId.split(":")[1];
    if (btn === "sistemas") {
      return interaction.update({ components: buildSistemasPanel() });
    }
    if (btn === "outros") {
      return interaction.update({ components: await categoryPanel("outros", interaction.guildId) });
    }
    if (btn === "mais") {
      return interaction.reply({
        components: require("../ui/mainMenu").buildMoreOptions(),
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
      });
    }
    // Quem pode configurar os sistemas do /menu
    if (btn === "acesso") {
      return require("./accessHandlers").openAccessPanel(interaction);
    }
    // Item "Comandos do bot" do menu de três pontos: abre o mesmo painel do /help (mensagem só sua, o /menu continua aberto)
    if (btn === "comandos") {
      const { renderHome } = require("./helpHandlers");
      return interaction.reply({
        components: await renderHome(interaction),
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
      });
    }
    // Compatibilidade: atalhos diretos ainda usados pela busca (aparencia, comunidade, moderacao)
    const { openMainOption } = require("./selectHandlers");
    return openMainOption(interaction, btn);
  }

  // /menu: lista de sistemas de uma categoria (cat:<categoria>:<ação>:<valor>)
  if (customId.startsWith("cat:")) {
    const [, group, action, arg] = customId.split(":");
    const selects = require("./selectHandlers");
    const messageId = interaction.message?.id;

    // Categoria "outros" — abre diretamente o sistema correspondente
    if (group === "outros") {
      if (action === "prev" || action === "next") {
        const page = Math.max(0, Number(arg) || 0);
        rememberCategoryPage(messageId, "outros", page);
        return interaction.update({ components: await categoryPanel("outros", interaction.guildId, page) });
      }
      if (action === "open") {
        const { OUTROS_OPCOES } = require("../ui/outros");
        const { PAGE_SIZE } = require("../ui/categoryPanel");
        rememberCategoryPage(messageId, "outros", Math.floor(Math.max(0, OUTROS_OPCOES.findIndex((o) => o.value === arg)) / PAGE_SIZE));
        return selects.openOutrosOption(interaction, arg);
      }
      return;
    }

    // Categoria "sistemas" — abre o painel do sistema principal (aparencia/comunidade/moderacao)
    if (group === "sistemas") {
      if (action === "open") {
        return selects.openMainOption(interaction, arg);
      }
      return;
    }

    if (action === "prev" || action === "next") {
      const page = Math.max(0, Number(arg) || 0);
      rememberCategoryPage(messageId, group, page);
      return interaction.update({ components: await categoryPanel(group, interaction.guildId, page) });
    }

    if (action === "open") {
      const options =
        group === "geral"
          ? GERAL_OPCOES
          : group === "moderacao"
            ? require("../ui/moderacao").MODERACAO_OPCOES
            : group === "self"
              ? SELF_OPCOES
              : require("../ui/comunidade").COMUNIDADE_OPCOES;
      const { PAGE_SIZE } = require("../ui/categoryPanel");
      rememberCategoryPage(messageId, group, Math.floor(Math.max(0, options.findIndex((o) => o.value === arg)) / PAGE_SIZE));
      if (group === "self") return selects.openSelfOption(interaction, arg);
      if (group === "geral") return selects.openGeralOption(interaction, arg);
      return group === "moderacao"
        ? selects.openModeracaoOption(interaction, arg)
        : selects.openComunidadeOption(interaction, arg);
    }
    return; // "idx" (indicador de página) está sempre desativado
  }

  // Botão "Abrir" nos resultados da pesquisa: menu_open:<grupo>:<sistema>
  if (customId.startsWith("menu_open:")) {
    return require("./selectHandlers").openSystem(interaction, customId.slice("menu_open:".length));
  }

  switch (customId) {
    case "menu_search": {
      return openSearchModal(interaction);
    }

    case "back_main": {
      // Volta para o painel principal completo (com as informações e o botão Buscar)
      const prefix = await getPrefix(interaction.guild.id);
      return interaction.update({
        components: buildMainMenu({ guild: interaction.guild, client: interaction.client, prefix }),
      });
    }

    case "back_sistemas": {
      // Dentro de uma categoria (Comunidade, Moderação, Self): volta para a página Sistemas
      return interaction.update({ components: buildSistemasPanel() });
    }

    case "back_geral": {
      return interaction.update({ components: await categoryPanel("geral", interaction.guildId, recallCategoryPage(interaction.message?.id, "geral")) });
    }

    case "back_moderacao": {
      return interaction.update({ components: await categoryPanel("moderacao", interaction.guildId, recallCategoryPage(interaction.message?.id, "moderacao")) });
    }

    // ── Bio Panel (configuração e verificação pública) ───────────────────────
    case "bp_home":
    case "bp_toggle":
    case "bp_token_set":
    case "bp_token_clear":
    case "bp_invite_refresh":
    case "bp_invite_clear":
    case "bp_panel_create": {
      return handleBioPanelButton(interaction);
    }

    // ── Cargos por tag (configuração e botão público) ────────────────────────
    case "tp_home":
    case "tp_toggle":
    case "tp_panel_create": {
      return handleTagPanelButton(interaction);
    }

    case "back_self": {
      return interaction.update({ components: await categoryPanel("self", interaction.guildId, recallCategoryPage(interaction.message?.id, "self")) });
    }

    case "back_comunidade": {
      return interaction.update({ components: await categoryPanel("comunidade", interaction.guildId, recallCategoryPage(interaction.message?.id, "comunidade")) });
    }

    case "back_outros": {
      return interaction.update({ components: await categoryPanel("outros", interaction.guildId, recallCategoryPage(interaction.message?.id, "outros")) });
    }

    default:
      if (customId.startsWith("bp_panel:") || customId.startsWith("bp_panel_edit:")) {
        return handleBioPanelButton(interaction);
      }
      if (customId.startsWith("bp_verify:")) {
        return handleBioPanelVerify(interaction);
      }
      if (customId.startsWith("tp_panel:") || customId.startsWith("tp_panel_edit:")) {
        return handleTagPanelButton(interaction);
      }
      if (customId.startsWith("tp_verify:")) {
        return handleTagPanelVerify(interaction);
      }
      return;
  }
}

module.exports = { handleButton };
