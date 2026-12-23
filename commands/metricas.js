const { SlashCommandBuilder, InteractionContextType } = require("discord.js");
const { collectMetrics } = require("../utils/metrics");
const { buildMetricsPanel } = require("../ui/metricas");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { isBypassUser } = require("../bypass");
const { replyDenied } = require("../utils/notice");
const { fastReply } = require("../utils/fastReply");

// /metricas: painel com a saúde do bot, memória (RAM), processo, Discord e banco de dados.
// Só quem tem um dos cargos de utils/staffRoles.js pode usar (igual ao painelps).
module.exports = {
  name: "metricas",
  category: "Utilidades",
  staffOnly: true,

  data: new SlashCommandBuilder()
    .setName("metricas")
    .setDescription("Mostra a saúde, a memória, o processo e o banco de dados do bot.")
    .setContexts(InteractionContextType.Guild),

  async executeSlash(interaction) {
    if (!(isBypassUser(interaction.member) || interaction.member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS))) {
      return replyDenied(interaction, "Este comando é só para a equipe.");
    }

    // Resposta efêmera: só quem usou o comando vê o painel
    await fastReply(interaction, async () => ({ components: buildMetricsPanel(await collectMetrics(interaction.client, interaction.guild)) }));
  },
};
