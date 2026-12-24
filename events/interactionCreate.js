const { MessageFlags } = require("discord.js");
const { runAs } = require("../utils/logs/actor");
const { handleButton } = require("../handlers/buttonHandlers");
const { handleSelect } = require("../handlers/selectHandlers");
const { handleModal } = require("../handlers/modalHandlers");
const { touchMenu } = require("../utils/menuSession");
const { installMenuDecorator } = require("../utils/menuDecorator");
const { prepare: prepareNav } = require("../utils/navHistory");
const { touchRolePanel } = require("../utils/rolePanelSession");
const { runProtected, opensModal, MODAL_AUTO_DEFER_MS } = require("../utils/safeInteraction");
const { track } = require("../utils/metrics");
const { handlePage } = require("../utils/componentStyle");

module.exports = {
  name: "interactionCreate",
  execute(interaction) {
    // tudo o que o bot fizer por causa desta interação fica registrado no nome de quem a usou
    return runAs(interaction.user, () => handle(interaction));
  },
};

async function handle(interaction) {
  // Contadores do comando metricas
  if (interaction.isAutocomplete()) track("autocomplete");
  else if (interaction.isChatInputCommand()) track("slash");
  else if (interaction.isButton()) track("botoes");
  else if (interaction.isAnySelectMenu()) track("menus");
  else if (interaction.isModalSubmit()) track("modais");

  // Autocomplete (ex.: lista de banidos do /unban). Cada comando pode exportar "autocomplete".
  if (interaction.isAutocomplete()) {
    try {
      await interaction.client.commands.get(interaction.commandName)?.autocomplete?.(interaction);
    } catch (err) {
      console.error("[AUTOCOMPLETE] Erro:", err.message);
      interaction.respond([]).catch(() => {});
    }
    return;
  }

  try {
    // Select de páginas das telas de configuração
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith("page:")) {
      touchMenu(interaction);
      return await handlePage(interaction);
    }

    // Slash commands (ex.: /ban, /kick, /mute). Cada comando exporta "executeSlash".
    if (interaction.isChatInputCommand()) {
      const command = interaction.client.commands.get(interaction.commandName);
      if (!command?.executeSlash) return;
      return await command.executeSlash(interaction);
    }

    // Renova o prazo de expiração do menu principal
    if (
      (interaction.isMessageComponent() || interaction.isModalSubmit()) &&
      !interaction.customId?.startsWith("help:") // o /help não renova o prazo do n!menu
    ) {
      touchMenu(interaction);
    }

    // /menu: botão de salvar (mostra o aviso "Salvo" no topo)
    if (interaction.isButton() && interaction.customId === "menu_save") {
      return await require("../utils/saveNotice").handleSave(interaction);
    }

    // /menu: subtítulo "Painel > ..." e botão Voltar fora do container em todas as telas
    if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
      installMenuDecorator(interaction);
    }

    // Renova o prazo de expiração do painel do comando groles
    if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
      touchRolePanel(interaction);
    }

    // Botão Voltar: troca o clique pela ação que abriu a página anterior (utils/navHistory.js).
    // Se a página anterior foi aberta por um select, o handler de select é quem reabre.
    if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
      const replay = prepareNav(interaction);
      if (replay?.kind === "select") return await runProtected(interaction, handleSelect, { deferMs: MODAL_AUTO_DEFER_MS });
    }

    // TODOS os botões passam pela confirmação automática (deferUpdate) e avisam se algo falhar.
    // Os que abrem modal esperam um pouco mais antes de serem confirmados (o modal precisa ser a 1ª resposta).
    // Para desligar tudo sem mexer no código: defina BOTAO_PROTECAO=off nas variáveis de ambiente da Render.
    if (interaction.isButton()) {
      if (process.env.BOTAO_PROTECAO === "off") return await handleButton(interaction);
      const deferMs = opensModal(interaction.customId) ? MODAL_AUTO_DEFER_MS : undefined;
      return await runProtected(interaction, handleButton, { deferMs });
    }

    if (
      interaction.isStringSelectMenu() ||
      interaction.isChannelSelectMenu() ||
      interaction.isRoleSelectMenu() ||
      interaction.isUserSelectMenu() // select de pessoas do painel groles
    ) {
      // Mesma proteção dos botões: se o select demorar além do prazo do Discord, ele é confirmado sozinho (ganha
      // 15 min) em vez de mostrar "Esta interação falhou". Quem responde rápido não é afetado. Selects podem abrir
      // modal, então usam a folga maior. Erros continuam indo para o aviso padrão abaixo (bubble).
      if (process.env.BOTAO_PROTECAO === "off") return await handleSelect(interaction);
      return await runProtected(interaction, handleSelect, { deferMs: MODAL_AUTO_DEFER_MS, bubble: true });
    }

    if (interaction.isModalSubmit()) {
      return await handleModal(interaction);
    }
  } catch (err) {
    track("erros");
    console.error("[INTERACTION] Erro:", err);
    const payload = {
      content: "Ocorreu um erro ao processar essa ação.",
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.replied || interaction.deferred) {
      interaction.followUp(payload).catch(() => {});
    } else {
      interaction.reply(payload).catch(() => {});
    }
  }
}
