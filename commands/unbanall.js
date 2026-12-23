const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { buildView } = require("../ui/unbanall");
const { createSession, attachMessage, getSession } = require("../utils/unbanall/state");
const { fetchAllBans } = require("../handlers/unbanallHandlers");
const { isBypassUser } = require("../bypass");
const { fail, denied } = require("../utils/notice");

const V2 = MessageFlags.IsComponentsV2;

module.exports = {
  name: "unbanall",
  description: "Painel de banimentos: desbanimento em massa, desbanir um por um e banir várias pessoas.",
  usage: "unbanall",
  category: "Moderação",
  staffOnly: true,

  async execute(message) {
    if (!isBypassUser(message.member) && !message.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return denied(message.channel, "Você precisa da permissão **Banir Membros**.");
    }
    if (!message.guild.members.me.permissions.has(PermissionFlagsBits.BanMembers)) {
      return fail(message.channel, "Me dê a permissão **Banir Membros** e use o comando de novo.");
    }

    // O painel aparece na hora; a lista de banidos (que pode ser grande) carrega em seguida
    const session = createSession({ guild: message.guild, authorId: message.author.id });
    session.notice = "Carregando a lista de banidos...";
    const panel = await message.channel.send({ components: buildView(session), flags: V2, allowedMentions: { parse: [] } });
    attachMessage(session, panel);

    session.loading = fetchAllBans(message.guild)
      .then((bans) => {
        session.bans = bans;
        session.bansAt = Date.now();
        session.notice = null;
      })
      .catch((err) => {
        console.error("[UNBANALL] Não consegui ler os banidos:", err?.message ?? err);
        session.bansError = true;
        session.notice = "Não consegui ler a lista de banidos. Verifique a minha permissão Banir Membros.";
      })
      .then(async () => {
        session.loading = null;
        // só redesenha se a pessoa ainda estiver na tela inicial
        if (session.view !== "home" || session.job || !getSession(panel.id)) return;
        await panel.edit({ components: buildView(session), flags: V2, allowedMentions: { parse: [] } }).catch(() => {});
        session.notice = null;
      });
  },
};
