const { MessageFlags, PermissionFlagsBits, SlashCommandBuilder, InteractionContextType } = require("discord.js");
const store = require("../utils/msgBuilder/store");
const { renderDraft } = require("../utils/msgBuilder/render");
const { buildView, buildNotice } = require("../ui/mensagemPanels");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { isBypassUser } = require("../bypass");

const V2 = MessageFlags.IsComponentsV2;

// /mensagem: abre direto o painel principal do Criador de mensagens, numa resposta efêmera
// (só quem usou o comando vê). Não existe mais a mensagem pública com o botão "Abrir editor".
// Só quem tem um dos cargos de utils/staffRoles.js (ou Administrador) pode usar.
module.exports = {
  name: "mensagem",
  category: "Comunidade",
  description: "Abre o criador de mensagens (só você vê).",
  staffOnly: true,

  data: new SlashCommandBuilder()
    .setName("mensagem")
    .setDescription("Abre o criador de mensagens. Só você vê o painel.")
    .setContexts(InteractionContextType.Guild),

  async executeSlash(interaction) {
    const { guild, member, user } = interaction;

    const allowed =
      member?.permissions?.has(PermissionFlagsBits.Administrator) || (isBypassUser(member) || member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS));
    if (!allowed) {
      return interaction.reply({ content: "Você não tem permissão para usar este comando.", flags: MessageFlags.Ephemeral });
    }

    // Confirma logo (o banco pode demorar) e abre o painel em seguida
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const draft = await store.getDraft(guild.id, user.id);
      const report = await renderDraft(draft);
      await interaction.editReply({
        components: buildView("home", { guild, draft, report }),
        flags: V2,
        allowedMentions: { parse: [] },
      });
    } catch (err) {
      console.error("[MENSAGEM] Erro ao abrir o criador:", err);
      await interaction
        .editReply({ components: buildNotice("Não consegui abrir o criador de mensagens agora. Tente de novo em instantes."), flags: V2 })
        .catch(() => {});
    }
  },
};
