const { AuditLogEvent } = require("discord.js");
const { activeCategory, deliver } = require("./send");
const { findAudit } = require("./audit");
const { code, userChip, executorChip, roleChip, permName, stamp, field, group } = require("./format");
const { botRole } = require("./botRole");
const { getCommandExit } = require("./suppress");

// Permissões que merecem atenção quando um bot recebe
const DANGEROUS = [
  "Administrator",
  "ManageGuild",
  "ManageRoles",
  "ManageChannels",
  "ManageWebhooks",
  "BanMembers",
  "KickMembers",
  "ModerateMembers",
  "ManageMessages",
  "MentionEveryone",
  "ViewAuditLog",
  "ManageNicknames",
  "ManageGuildExpressions",
];

// Confere um selo da conta sem quebrar se o nome do selo não existir nesta versão do discord.js
const hasFlag = (user, name) => {
  try {
    return Boolean(user.flags?.has(name));
  } catch {
    return false;
  }
};

const chips = (names, limit = 15) => {
  if (!names.length) return code("Nenhuma");
  const shown = names.slice(0, limit).map((n) => code(permName(n))).join(" ");
  return names.length > limit ? `${shown} e mais ${names.length - limit}` : shown;
};

module.exports = [
  // Bot adicionado ao servidor
  {
    name: "guildMemberAdd",
    async execute(member) {
      if (!member.user.bot) return;
      const { guild } = member;

      // Esta categoria só registra bots: não usa o "Ignorar bots"
      const cfg = await activeCategory(guild, "bots", false);
      if (!cfg) return;

      // Dados completos do bot (selos) e quem o adicionou (registro de auditoria)
      const [freshUser, entry] = await Promise.all([
        member.user.fetch().catch(() => null),
        findAudit(guild, AuditLogEvent.BotAdd, member.id, { tries: 3, maxAge: 30000 }),
      ]);
      const user = freshUser ?? member.user;

      // O Discord cria um cargo próprio do bot ao adicioná-lo (pode chegar um instante depois)
      const role = botRole(guild, member.id);
      const perms = member.permissions.toArray();
      const isAdmin = perms.includes("Administrator");
      const risky = perms.filter((p) => DANGEROUS.includes(p));

      const bots = guild.members.cache.filter((m) => m.user.bot).size;
      const adder = entry?.executor ? guild.members.cache.get(entry.executor.id) : null;

      const details = [
        field("Tag", code(user.username)),
        field("ID", code(user.id)),
        field("Conta criada em", stamp(user.createdTimestamp)),
        field("Entrou em", stamp(member.joinedTimestamp ?? Date.now())),
        field("Selo de verificado", hasFlag(user, "VerifiedBot") ? "Sim, bot verificado pelo Discord" : "Não verificado"),
        field("Interações por HTTP", hasFlag(user, "BotHTTPInteractions") ? "Sim" : "Não"),
        field("Bots no servidor", code(bots)),
        field("Total de membros", code(guild.memberCount)),
      ];

      const items = [
        group("Bot", [userChip(user)]),
        group("Detalhes", details),
        group("Adicionado por", [
          executorChip(entry),
          entry?.executor && field("Conta criada em", stamp(entry.executor.createdTimestamp)),
          adder?.joinedTimestamp && field("Entrou no servidor em", stamp(adder.joinedTimestamp)),
        ]),
      ];

      if (role) {
        items.push(
          group("Cargo do bot", [
            roleChip(role),
            field("Posição", code(`${role.position} de ${guild.roles.cache.size - 1}`)),
            field("Cor", code(role.hexColor)),
            field("Exibido separado", role.hoist ? "Sim" : "Não"),
            field("Mencionável", role.mentionable ? "Sim" : "Não"),
          ])
        );
      } else {
        items.push(field("Cargo do bot", code("Ainda não encontrado")));
      }

      items.push(
        group("Permissões", [
          field("Total", code(isAdmin ? "Todas (Administrador)" : `${perms.length}`)),
          field("Permissões sensíveis", chips(risky)),
          !isAdmin && field("Todas as permissões", chips(perms, 20)),
        ])
      );

      if (isAdmin) {
        items.push(field("Alerta", "Este bot entrou com a permissão de Administrador."));
      } else if (risky.length) {
        items.push(field("Alerta", "Este bot tem permissões sensíveis, confira se são mesmo necessárias."));
      }

      await deliver(guild, cfg, {
        title: "Bot adicionado ao servidor",
        thumbnail: user.displayAvatarURL(),
        items,
      });
    },
  },

  // Bot banido (vai para o canal de Logs de bots; o log de Banimentos continua separado)
  {
    name: "guildBanAdd",
    async execute(ban) {
      const { guild, user } = ban;
      if (!user?.bot) return;

      const cfg = await activeCategory(guild, "bots", false);
      if (!cfg) return;

      const entry = await findAudit(guild, AuditLogEvent.MemberBanAdd, user.id);
      await deliver(guild, cfg, {
        title: "Bot banido",
        thumbnail: user.displayAvatarURL(),
        items: [
          group("Bot", [userChip(user)]),
          group("Detalhes", [
            field("Tag", code(user.username)),
            field("ID", code(user.id)),
            field("Conta criada em", stamp(user.createdTimestamp)),
            field("Motivo", entry?.reason ?? ban.reason ?? "Não informado"),
          ]),
          field("Por", executorChip(entry)),
        ],
      });
    },
  },

  // Bot expulso (ou removido do servidor por alguém). Se o bot só saiu sozinho, não há registro e nada é enviado.
  {
    name: "guildMemberRemove",
    async execute(member) {
      const { guild } = member;
      const user = member.user;
      if (!user?.bot) return;
      if (getCommandExit(guild.id, user.id) === "ban") return; // banimento: o log sai em guildBanAdd

      const cfg = await activeCategory(guild, "bots", false);
      if (!cfg) return;

      const entry = await findAudit(guild, AuditLogEvent.MemberKick, user.id);
      if (!entry) return; // saiu sozinho ou foi banido

      const role = botRole(guild, user.id);
      await deliver(guild, cfg, {
        title: "Bot expulso",
        thumbnail: user.displayAvatarURL(),
        items: [
          group("Bot", [userChip(user)]),
          group("Detalhes", [
            field("Tag", code(user.username)),
            field("ID", code(user.id)),
            member.joinedTimestamp && field("Entrou em", stamp(member.joinedTimestamp)),
            role && field("Cargo do bot", `<@&${role.id}> ${code(role.name)}`),
            field("Motivo", entry.reason ?? "Não informado"),
          ]),
          field("Por", executorChip(entry)),
        ],
      });
    },
  },
];
