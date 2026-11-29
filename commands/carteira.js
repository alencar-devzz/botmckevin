const { MessageFlags, SlashCommandBuilder, InteractionContextType } = require("discord.js");
const { getBalance } = require("../utils/carteira/store");
const { getConfig } = require("../utils/eventoMoedas/store");
const { buildWalletPanel, buildNotice } = require("../ui/carteira");

// /carteira: mostra o saldo de moedas de quem usou o comando (Evento de Moedas e outros sistemas de ganhos).
// A resposta é efêmera (só quem usou vê) e em Components V2.
module.exports = {
  name: "carteira",
  category: "Utilidades",

  data: new SlashCommandBuilder()
    .setName("carteira")
    .setDescription("Mostra o seu saldo de moedas.")
    .setContexts(InteractionContextType.Guild),

  async executeSlash(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      // Pode ser desligado em /menu → Comunidade e interação → Evento de Moedas
      const config = await getConfig(interaction.guildId);
      if (config.walletEnabled === false) {
        return await interaction.editReply({
          components: buildNotice("O comando /carteira está desativado neste servidor."),
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { parse: [] },
        });
      }

      const balance = await getBalance(interaction.guildId, interaction.user.id);
      const display = interaction.member ?? interaction.user;

      await interaction.editReply({
        components: buildWalletPanel({
          name: interaction.member?.displayName ?? interaction.user.username,
          avatarUrl: display.displayAvatarURL({ extension: "png", size: 256 }),
          balance,
        }),
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    } catch (err) {
      console.error("[CARTEIRA] Erro no comando:", err);
      await interaction
        .editReply({
          components: buildNotice("Não consegui carregar a sua carteira agora. Tente de novo em instantes."),
          flags: MessageFlags.IsComponentsV2,
        })
        .catch(() => {});
    }
  },
};
