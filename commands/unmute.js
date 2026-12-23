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
  name: "unmute",

  // /unmute usuario:@pessoa motivo:texto
  data: new SlashCommandBuilder()
    .setName("unmute")
    .setDescription("Remove o mute de um membro.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) =>
      o.setName("usuario").setDescription("Quem será desmutado.").setRequired(true)
    )
    .addStringOption((o) =>
      o.setName("motivo").setDescription("Motivo do desmute.").setMaxLength(512)
    ),

  async executeSlash(interaction) {
    const permitido = await requirePermission(
      interaction,
      PermissionFlagsBits.ModerateMembers,
      "Você não tem permissão para desmutar membros."
    );
    if (!permitido) return;

    const user = interaction.options.getUser("usuario", true);
    const member = interaction.options.getMember("usuario");
    const reason = interaction.options.getString("motivo")?.trim() || null;

    const erro = validateTarget(interaction, {
      user,
      member,
      requireMember: true,
      botCheck: "moderatable",
    });
    if (erro) return replyEphemeral(interaction, erro);

    const estaMutado =
      member.communicationDisabledUntilTimestamp &&
      member.communicationDisabledUntilTimestamp > Date.now();

    if (!estaMutado) {
      return replyEphemeral(interaction, "Esse usuário não está mutado.");
    }

    return sendConfirm(interaction, {
      action: "unmute",
      title: `Unmute · ${user.tag ?? user.username}`,
      question: `Deseja realmente desmutar ${user.tag ?? user.username}?`,
      user,
      member,
      reason,
    });
  },

  async execute(message, args) {
    if (!isBypassUser(message.member) && !message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return denied(message.channel, "Você precisa da permissão **Castigar Membros**.");
    }

    const { user, member, reason, error } = await resolveTarget(message, args);
    if (error) {
      return fail(message.channel, `${error}
Exemplo: \`${await getPrefix(message.guild.id)}unmute @pessoa motivo\``);
    }

    if (!member) {
      return fail(message.channel, "Esse usuário não está neste servidor. Confira a menção ou o ID.");
    }

    const estaMutado =
      member.communicationDisabledUntilTimestamp &&
      member.communicationDisabledUntilTimestamp > Date.now();

    if (!estaMutado) {
      return fail(message.channel, "Esse usuário não está mutado. Não há nada para remover.");
    }

    const avatarUrl = user.displayAvatarURL({ extension: "png", size: 256 });
    const panelMsg = await message.channel.send({
      components: buildConfirmPanel({
        title: `Unmute · ${user.tag ?? user.username}`,
        question: `Deseja realmente desmutar ${user.tag ?? user.username}?`,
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
        action: "unmute",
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
