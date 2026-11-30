const { AuditLogEvent } = require("discord.js");
const { activeCategory, deliver } = require("./send");
const { findAudit } = require("./audit");
const { code, userChip, executorChip, roleMentions, stamp, field, group } = require("./format");
const { getCommandExit } = require("./suppress");
const InviteJoin = require("../../database/models/InviteJoin");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// O rastreador de convites (events/inviteTracker.js) grava a entrada quase junto com este log.
// Espera um pouco e tenta de novo; se não achar, o log sai sem "Convite usado".
async function findInviteJoin(member) {
  for (const wait of [1200, 1800]) {
    await sleep(wait);
    const doc = await InviteJoin.findOne({
      guildId: member.guild.id,
      userId: member.id,
      joinedAt: { $gte: new Date(Date.now() - 2 * 60_000) },
    })
      .sort({ joinedAt: -1 })
      .lean()
      .catch(() => null);
    if (doc) return doc;
  }
  return null;
}

module.exports = [
  // Entrada
  {
    name: "guildMemberAdd",
    async execute(member) {
      const cfg = await activeCategory(member.guild, "entradas", member.user.bot);
      if (!cfg) return;

      const invite = await findInviteJoin(member);

      await deliver(member.guild, cfg, {
        title: "Membro entrou",
        thumbnail: member.displayAvatarURL(),
        items: [
          group("Usuário", [userChip(member.user)]),
          group("Detalhes", [
            field("Tag", code(member.user.username)),
            field("ID", code(member.id)),
            field("Conta criada em", stamp(member.user.createdTimestamp)),
            field("Total de membros", code(member.guild.memberCount)),
            invite && field("Convite usado", code(invite.code)),
            invite && field("Convidado por", `<@${invite.inviterId}>`),
          ]),
        ],
      });
    },
  },

  // Saída (e expulsão, quando foi expulso)
  {
    name: "guildMemberRemove",
    async execute(member) {
      const { guild } = member;
      const user = member.user;
      if (!user) return;

      // Kick/ban feito pelo comando: sem log de saída (e sem lista de cargos); só Expulsão ou Banimento
      const byCommand = getCommandExit(guild.id, user.id);
      if (byCommand === "ban") return; // o log de Banimento sai em guildBanAdd

      const leaveCfg = byCommand ? null : await activeCategory(guild, "entradas", user.bot);
      if (leaveCfg) {
        const roles = member.roles?.cache
          ? [...member.roles.cache.values()].filter((r) => r.id !== guild.id).slice(0, 15)
          : [];

        await deliver(guild, leaveCfg, {
          title: "Membro saiu",
          thumbnail: user.displayAvatarURL(),
          items: [
            group("Usuário", [userChip(user)]),
            group("Detalhes", [
              field("Tag", code(user.username)),
              field("ID", code(user.id)),
              field("Conta criada em", stamp(user.createdTimestamp)),
              member.joinedTimestamp && field("Entrou em", stamp(member.joinedTimestamp)),
              field("Cargos", roles.length ? roleMentions(roles) : code("Nenhum")),
              field("Total de membros", code(guild.memberCount)),
            ]),
          ],
        });
      }

      // Expulsão: só olha o registro de auditoria se a categoria estiver ativa
      const kickCfg = await activeCategory(guild, "expulsoes", user.bot);
      if (!kickCfg) return;

      const entry = await findAudit(guild, AuditLogEvent.MemberKick, user.id);
      if (!entry) return; // saiu sozinho

      await deliver(guild, kickCfg, {
        title: "Membro expulso",
        thumbnail: user.displayAvatarURL(),
        items: [
          group("Usuário", [userChip(user)]),
          group("Detalhes", [field("Motivo", entry.reason ?? "Não informado")]),
          field("Por", executorChip(entry)),
        ],
      });
    },
  },
];
