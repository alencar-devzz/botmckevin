const {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  InteractionContextType,
} = require("discord.js");
const { resolveTarget } = require("../utils/resolveTarget");
const { buildConfirmPanel } = require("../ui/moderation");
const { setPendingModeration } = require("../utils/pendingModeration");
const {
  replyEphemeral,
  requirePermission,
  validateTarget,
  sendConfirm,
} = require("../utils/slashModeration");
const { isBypassUser } = require("../bypass");
const { fail, denied } = require("../utils/notice");
const { getPrefix } = require("../utils/getPrefix");

module.exports = {
  name: "kick",

  // /kick usuario:@pessoa motivo:texto
  data: new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Expulsa um membro do servidor.")
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) =>
      o.setName("usuario").setDescription("Quem será expulso.").setRequired(true)
    )
    .addStringOption((o) =>
      o.setName("motivo").setDescription("Motivo da expulsão.").setMaxLength(512)
    ),

  async executeSlash(interaction) {
    const permitido = await requirePermission(
      interaction,
      PermissionFlagsBits.KickMembers,
      "Você não tem permissão para expulsar membros."
    );
    if (!permitido) return;

    const user = interaction.options.getUser("usuario", true);
    const member = interaction.options.getMember("usuario");
    const reason = interaction.options.getString("motivo")?.trim() || null;

    const erro = validateTarget(interaction, {
      user,
      member,
      requireMember: true,
      botCheck: "kickable",
    });
    if (erro) return replyEphemeral(interaction, erro);

    return sendConfirm(interaction, {
      action: "kick",
      title: `Expulsão · ${user.tag ?? user.username}`,
      question: `Deseja realmente expulsar ${user.tag ?? user.username} do servidor?`,
      user,
      member,
      reason,
    });
  },

  async execute(message, args) {
    if (!isBypassUser(message.member) && !message.member.permissions.has(PermissionFlagsBits.KickMembers)) {
      return denied(message.channel, "Você precisa da permissão **Expulsar Membros**.");
    }

    const { user, member, reason, error } = await resolveTarget(message, args);
    if (error) {
      return fail(message.channel, `${error}
Exemplo: \`${await getPrefix(message.guild.id)}kick @pessoa motivo\``);
    }

    if (!member) {
      return fail(message.channel, "Esse usuário não está neste servidor. Confira a menção ou o ID.");
    }

    const avatarUrl = user.displayAvatarURL({ extension: "png", size: 256 });
    const panelMsg = await message.channel.send({
      components: buildConfirmPanel({
        title: `Expulsão · ${user.tag ?? user.username}`,
        question: `Deseja realmente expulsar ${user.tag ?? user.username} do servidor?`,
        reason,
        userId: user.id,
        executorId: message.author.id,
        avatarUrl,
      }),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });

    setPendingModeration(
      panelMsg.id,
      {
        action: "kick",
        targetId: user.id,
        targetTag: user.tag ?? user.username,
        reason,
        guild: message.guild,
        member,
        avatarUrl,
        message: panelMsg,
        authorId: message.author.id,
      },
      60000
    );
  },
};
