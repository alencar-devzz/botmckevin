const { MessageFlags, SlashCommandBuilder, InteractionContextType } = require("discord.js");
const { replyFail } = require("../utils/notice");
const { fastReply } = require("../utils/fastReply");
const { getStats } = require("../utils/invites/store");
const { isTracking } = require("../utils/invites/tracker");
const { getInviteConfig } = require("../utils/invites/configStore");
const { buildInvitesPanel, buildNotice } = require("../ui/convites");

// /convites [pessoa]: mostra quantos convites a pessoa criou e quantos entraram, saíram e são contas recentes.
// Sem escolher ninguém, mostra os convites de quem usou o comando. A resposta é efêmera (só quem usou vê).
module.exports = {
  name: "convites",
  category: "Utilidades",

  data: new SlashCommandBuilder()
    .setName("convites")
    .setDescription("Mostra os convites de uma pessoa: criados, entradas, saídas e contas recentes.")
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) =>
      o.setName("usuário").setDescription("De quem ver os convites (deixe vazio para ver os seus).")
    ),

  async executeSlash(interaction) {
    try {
      await fastReply(interaction, async () => {
        const user = interaction.options.getUser("usuário") ?? interaction.user;
        const member = interaction.options.getMember("usuário") ?? (user.id === interaction.user.id ? interaction.member : null);
        const cfg = await getInviteConfig(interaction.guildId);
        const stats = await getStats(interaction.guildId, user.id, cfg.fakeDays);
        return {
          components: buildInvitesPanel({
            stats,
            name: user.username,
            avatarUrl: (member ?? user).displayAvatarURL({ extension: "png", size: 256 }),
            tracking: isTracking(interaction.guildId),
          }),
        };
      });
    } catch (err) {
      console.error("[CONVITES] Erro no comando:", err);
      const text = "Não consegui carregar os convites. Use `/convites` de novo em alguns segundos.";
      const send =
        interaction.deferred || interaction.replied
          ? interaction.editReply({ components: buildNotice(text), flags: MessageFlags.IsComponentsV2 })
          : replyFail(interaction, text);
      await send.catch(() => {});
    }
  },
};
