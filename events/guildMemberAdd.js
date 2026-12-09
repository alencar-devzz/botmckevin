const { MessageFlags, ContainerBuilder, TextDisplayBuilder } = require("discord.js");
const { getGuildConfig } = require("../database/getGuildConfig");
const { sendGreeting, sendWelcomeDm, accountAgeDays, sendPortariaAlert, tempBan, BAN_MINUTES } = require("../utils/portaria");
const { runGate } = require("../utils/antiraid/joinGate");

async function addRoles(member, roleIds) {
  for (const roleId of roleIds ?? []) {
    const role = member.guild.roles.cache.get(roleId);
    if (role) await member.roles.add(role).catch(() => {});
  }
}

// Filtro de contas novas: avisa o membro na DM e expulsa (ou bane por 30 minutos). Retorna true se barrou.
async function filterNewAccount(member, config) {
  if (!config.accountFilterEnabled || !config.accountMinAgeDays) return false;
  if (accountAgeDays(member) >= config.accountMinAgeDays) return false;

  const days = config.accountMinAgeDays;
  const ban = config.accountFilterAction === "ban30";

  await member
    .send({
      components: [
        new ContainerBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent("### Entrada não permitida"),
            new TextDisplayBuilder().setContent(
              `O servidor **${member.guild.name}** só aceita contas com pelo menos **${days} dia(s)** de criação. Tente entrar novamente quando a sua conta atingir esse tempo.`
            )
          ),
      ],
      flags: MessageFlags.IsComponentsV2,
    })
    .catch(() => {});

  const reason = `Portaria: conta com menos de ${days} dia(s)`;
  const done = await (ban ? tempBan(member, reason) : member.kick(reason)).then(() => true).catch(() => false);

  await sendPortariaAlert(
    member.guild,
    config.accountAlertChannel,
    done ? "Conta nova barrada" : "Conta nova detectada (não consegui barrar)",
    [
      `Membro: ${member.user.tag} (\`${member.id}\`)`,
      `Conta criada <t:${Math.floor(member.user.createdTimestamp / 1000)}:R> · mínimo de ${days} dia(s)`,
      done
        ? `Ação: ${ban ? `banido por ${BAN_MINUTES} minutos` : "expulso"}`
        : "Confira se eu tenho permissão e um cargo acima do membro.",
    ]
  );
  return done;
}

// Proteção contra bots: expulsa na hora qualquer aplicação adicionada (menos o próprio bot)
async function guardBot(member, config) {
  if (!config.botGuardEnabled || member.id === member.client.user.id) return false;

  const done = await member
    .kick("Portaria: proteção contra bots")
    .then(() => true)
    .catch(() => false);

  await sendPortariaAlert(
    member.guild,
    config.botGuardAlertChannel,
    done ? "Aplicação expulsa" : "Aplicação detectada (não consegui expulsar)",
    [
      `Aplicação: ${member.user.tag} (\`${member.id}\`)`,
      done ? "Ação: expulsa pela proteção contra bots." : "Confira se eu tenho Expulsar Membros e um cargo acima dela.",
    ]
  );
  return done;
}

module.exports = {
  name: "guildMemberAdd",
  async execute(member) {
    // O Anti-Raid (anti-bot e anti-alt) decide primeiro: quem for barrado não ganha cargo nem boas-vindas
    if (await runGate(member)) return;

    const config = await getGuildConfig(member.guild.id);

    // Liga/desliga do /menu: Portaria (cargos de bots, filtro, boas-vindas e DM) e Auto-roles
    const portariaOn = config.portariaEnabled !== false;
    const autoRolesOn = config.autoRolesEnabled !== false;

    // Bots: com a proteção ligada são expulsos; senão só recebem os cargos exclusivos de bots
    if (member.user.bot) {
      if (portariaOn && (await guardBot(member, config))) return;
      if (portariaOn) await addRoles(member, config.botAutoRoles);
      return;
    }

    if (portariaOn && (await filterNewAccount(member, config))) return;

    // Auto-roles
    if (autoRolesOn) await addRoles(member, config.autoRoles);

    // Boas-vindas no canal e na DM
    if (!portariaOn) return;
    await sendGreeting("welcome", member, config);
    await sendWelcomeDm(member, config);
  },
};
