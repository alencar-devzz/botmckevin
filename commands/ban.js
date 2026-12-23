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
  name: "ban",

  // /ban usuario:@pessoa motivo:texto
  // /ban id:123456789012345678 motivo:texto  (para quem já saiu do servidor)
  data: new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Bane um membro do servidor.")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) =>
      o.setName("usuario").setDescription("Quem será banido (membro do servidor).")
    )
    .addStringOption((o) =>
      o
        .setName("id")
        .setDescription("ID de quem será banido (serve para quem já saiu do servidor).")
        .setMaxLength(32)
    )
    .addStringOption((o) =>
      o.setName("motivo").setDescription("Motivo do banimento.").setMaxLength(512)
    ),

  async executeSlash(interaction) {
    const permitido = await requirePermission(
      interaction,
      PermissionFlagsBits.BanMembers,
      "Você não tem permissão para banir membros."
    );
    if (!permitido) return;

    const picked = interaction.options.getUser("usuario");
    const idText = interaction.options.getString("id")?.match(/\d{17,20}/)?.[0] ?? null;
    const reason = interaction.options.getString("motivo")?.trim() || null;

    if (!picked && !idText) {
      return replyEphemeral(interaction, "Escolha alguém em usuario ou informe o ID em id.");
    }

    // A consulta de banimento já sai junto com as outras
    const bannedLookup = interaction.guild.bans.fetch(picked?.id ?? idText).catch(() => null);

    // Pelo ID dá para banir quem não está mais no servidor
    const [user, member] = await Promise.all([
      picked ?? interaction.client.users.fetch(idText).catch(() => null),
      picked ? interaction.options.getMember("usuario") : interaction.guild.members.fetch(idText).catch(() => null),
    ]);
    if (!user) return replyEphemeral(interaction, "Não encontrei nenhum usuário com esse ID. Exemplo: `/ban id:123456789012345678`.");

    const erro = validateTarget(interaction, { user, member, botCheck: "bannable" });
    if (erro) return replyEphemeral(interaction, erro);

    const jaBanido = await bannedLookup;
    if (jaBanido) return replyEphemeral(interaction, "Esse usuário já está banido.");

    return sendConfirm(interaction, {
      action: "ban",
      title: `Banimento · ${user.tag ?? user.username}`,
      question: `Deseja realmente banir ${user.tag ?? user.username} do servidor?`,
      user,
      member,
      reason,
    });
  },

  async execute(message, args) {
    if (!isBypassUser(message.member) && !message.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return denied(message.channel, "Você precisa da permissão **Banir Membros**.");
    }

    // Com menção ou ID no comando, a consulta de banimento já começa junto com a busca da pessoa
    const guess = message.reference ? null : args.map((a) => a.match(/^(?:<@!?)?(\d{17,20})>?$/)?.[1]).find(Boolean);
    const early = guess ? message.guild.bans.fetch(guess).catch(() => null) : null;

    const { user, member, reason, error } = await resolveTarget(message, args);
    if (error) {
      return fail(message.channel, `${error}
Exemplo: \`${await getPrefix(message.guild.id)}ban @pessoa motivo\``);
    }

    const jaBanido = await (guess === user.id ? early : message.guild.bans.fetch(user.id).catch(() => null));
    if (jaBanido) {
      return fail(message.channel, "Esse usuário já está banido. Para liberar, use `unban ID`.");
    }

    const avatarUrl = user.displayAvatarURL({ extension: "png", size: 256 });
    const panelMsg = await message.channel.send({
      components: buildConfirmPanel({
        title: `Banimento · ${user.tag ?? user.username}`,
        question: `Deseja realmente banir ${user.tag ?? user.username} do servidor?`,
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
        action: "ban",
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
