const {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  InteractionContextType,
} = require("discord.js");
const { resolveTarget } = require("../utils/resolveTarget");
const { buildConfirmPanel } = require("../ui/moderation");
const { setPendingModeration } = require("../utils/pendingModeration");
const { replyEphemeral, requirePermission, sendConfirm } = require("../utils/slashModeration");
const { isBypassUser } = require("../bypass");
const { fail, denied } = require("../utils/notice");
const { getPrefix } = require("../utils/getPrefix");

// Lista de banidos guardada por poucos segundos: o autocomplete é chamado a cada letra digitada
const BAN_CACHE_MS = 15_000;
const banCache = new Map(); // guildId -> { at, list }

async function listBans(guild) {
  const cached = banCache.get(guild.id);
  if (cached && Date.now() - cached.at < BAN_CACHE_MS) return cached.list;
  const bans = await guild.bans.fetch({ limit: 1000, cache: false });
  const list = [...bans.values()].map((b) => b.user);
  banCache.set(guild.id, { at: Date.now(), list });
  return list;
}

const idFrom = (text) => String(text ?? "").match(/\d{17,20}/)?.[0] ?? null;

module.exports = {
  name: "unban",

  // /unban usuario:(lista de banidos do servidor, ou o ID) motivo:texto
  data: new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Remove o banimento de um usuário.")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName("usuario")
        .setDescription("Escolha na lista de banidos (ou cole o ID).")
        .setAutocomplete(true)
        .setRequired(true)
    )
    .addStringOption((o) =>
      o.setName("motivo").setDescription("Motivo do desbanimento.").setMaxLength(512)
    ),

  // Menu nativo do Discord (autocomplete) com os usuários banidos do servidor
  async autocomplete(interaction) {
    if (!isBypassUser(interaction.user) && !interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
      return interaction.respond([]);
    }

    const focused = String(interaction.options.getFocused() ?? "").trim().toLowerCase();
    let users;
    try {
      users = await listBans(interaction.guild);
    } catch {
      return interaction.respond([]); // bot sem permissão de ver os banimentos
    }

    const found = users
      .filter(
        (u) =>
          !focused ||
          u.username.toLowerCase().includes(focused) ||
          u.globalName?.toLowerCase().includes(focused) ||
          u.id.includes(focused)
      )
      .sort((a, b) => a.username.localeCompare(b.username))
      .slice(0, 25)
      .map((u) => ({
        name: `${u.globalName && u.globalName !== u.username ? `${u.globalName} · ` : ""}${u.username} (${u.id})`.slice(0, 100),
        value: u.id,
      }));

    return interaction.respond(found);
  },

  async executeSlash(interaction) {
    const permitido = await requirePermission(
      interaction,
      PermissionFlagsBits.BanMembers,
      "Você não tem permissão para desbanir membros."
    );
    if (!permitido) return;

    const userId = idFrom(interaction.options.getString("usuario", true));
    const reason = interaction.options.getString("motivo")?.trim() || null;
    if (!userId) {
      return replyEphemeral(interaction, "Escolha alguém na lista de banidos ou cole o ID.");
    }

    const banEntry = await interaction.guild.bans.fetch({ user: userId, force: true }).catch(() => null);
    if (!banEntry) {
      return replyEphemeral(interaction, "Esse usuário não está banido.");
    }
    const user = banEntry.user;

    return sendConfirm(interaction, {
      action: "unban",
      title: `Unban · ${user.tag ?? user.username}`,
      question: `Deseja realmente desbanir ${user.tag ?? user.username} do servidor?`,
      user,
      member: null,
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

    const { user, reason, error } = await resolveTarget(message, args);
    if (error) {
      return fail(message.channel, `${error}
Exemplo: \`${await getPrefix(message.guild.id)}unban ID motivo\``);
    }

    const banEntry = await (guess === user.id ? early : message.guild.bans.fetch(user.id).catch(() => null));
    if (!banEntry) {
      return fail(message.channel, "Esse usuário não está banido. Confira o ID.");
    }

    const avatarUrl = user.displayAvatarURL({ extension: "png", size: 256 });
    const panelMsg = await message.channel.send({
      components: buildConfirmPanel({
        title: `Unban · ${user.tag ?? user.username}`,
        question: `Deseja realmente desbanir ${user.tag ?? user.username} do servidor?`,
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
        action: "unban",
        targetId: user.id,
        targetTag: user.tag ?? user.username,
        reason,
        guild: message.guild,
        avatarUrl,
        message: panelMsg,
        authorId: message.author.id,
      },
      60000
    );
  },
};
