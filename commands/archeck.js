const { PermissionFlagsBits } = require("discord.js");
const { getAntiRaidConfig } = require("../utils/antiraid/store");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { BUILD } = require("../utils/antiraid/debug");
const { isBypassUser } = require("../bypass");

// n!archeck [@bot ou id]: mostra POR QUE o anti-spam / anti-link agiriam (ou não) neste canal e contra essa pessoa/bot.
// Só staff (mesmos cargos do n!painelps).
const yes = (v) => (v ? "✅" : "❌");
const PERMS = [
  ["ViewChannel", "Ver canal"],
  ["ManageMessages", "Gerenciar mensagens"],
  ["KickMembers", "Expulsar membros"],
  ["ModerateMembers", "Silenciar membros"],
  ["ManageWebhooks", "Gerenciar webhooks"],
];

function exemptReasons(cfgPart, member, channel, guild, isBot, isSpam) {
  const reasons = [];
  if (member.id === guild.ownerId) reasons.push("é o dono do servidor");
  if (cfgPart.exemptUsers.includes(member.id)) reasons.push("está em usuários isentos");
  if ([channel.id, channel.parentId].filter(Boolean).some((id) => cfgPart.exemptChannels.includes(id))) reasons.push("este canal/categoria está isento");
  const role = cfgPart.exemptRoles.find((id) => member.roles.cache.has(id));
  if (role) reasons.push(`tem o cargo isento <@&${role}>`);
  if (!isBot) {
    if (isSpam && member.permissions.has(PermissionFlagsBits.Administrator)) reasons.push("é administrador");
    if (cfgPart.ignoreStaff && member.permissions.has(PermissionFlagsBits.ManageMessages)) reasons.push("tem Gerenciar mensagens (ignorar staff ligado)");
  }
  return reasons;
}

module.exports = {
  name: "archeck",
  async execute(message, args) {
    const { guild, member, channel, client } = message;
    const reply = (content) => channel.send({ content: content.slice(0, 1990), allowedMentions: { parse: [] } });

    if (!(isBypassUser(member) || member.roles.cache.hasAny(...ALL_STAFF_ROLE_IDS))) {
      const sent = await reply(`${message.author}, você não tem permissão para usar este comando.`).catch(() => null);
      setTimeout(() => sent?.delete().catch(() => {}), 8000);
      return;
    }

    const cfg = await getAntiRaidConfig(guild.id);
    const { spam, antiLink } = cfg;
    const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
    const lines = [`**Diagnóstico do Anti-Raid** · versão \`${BUILD}\``];

    lines.push(
      "",
      `**Módulos (neste servidor)**`,
      `${yes(spam.enabled)} Anti-spam · limite ${spam.limit} msgs em ${spam.windowSec}s · avisos ${spam.warnings} · exige sinal ${yes(spam.requireSignal)} · ignorar staff ${yes(spam.ignoreStaff)}`,
      `${yes(antiLink.enabled)} Anti-link · modo \`${antiLink.mode}\` · punição \`${antiLink.punishment}\` · ignorar staff ${yes(antiLink.ignoreStaff)}`
    );

    const perms = me ? channel.permissionsFor(me) : null;
    lines.push("", `**Permissões do bot em #${channel.name}**`);
    if (perms) lines.push(PERMS.map(([flag, label]) => `${yes(perms.has(PermissionFlagsBits[flag]))} ${label}`).join(" · "));
    else lines.push("não consegui ler as permissões do bot");
    if (me) {
      const noManage = guild.channels.cache.filter(
        (c) => c.isTextBased?.() && !c.isThread?.() && c.permissionsFor(me) && !c.permissionsFor(me).has(PermissionFlagsBits.ManageMessages)
      );
      lines.push(
        noManage.size
          ? `⚠️ Em **${noManage.size}** canal(is) o bot NÃO tem Gerenciar mensagens (não consegue apagar): ${[...noManage.values()].slice(0, 6).map((c) => `<#${c.id}>`).join(" ")}`
          : "✅ O bot tem Gerenciar mensagens em todos os canais de texto"
      );
      lines.push(`Cargo mais alto do bot: posição **${me.roles.highest.position}** (<@&${me.roles.highest.id}>)`);
    }

    const target = args[0]?.replace(/[<@!&>]/g, "");
    if (target && /^\d{15,25}$/.test(target)) {
      const t = await guild.members.fetch(target).catch(() => null);
      if (!t) lines.push("", `Não achei \`${target}\` neste servidor (se for webhook, ele não aparece aqui).`);
      else {
        lines.push("", `**Sobre ${t.user.tag}** (${t.user.bot ? "bot" : "pessoa"})`);
        lines.push(
          `Cargo mais alto: posição **${t.roles.highest.position}** · o bot ${t.kickable ? "✅ consegue" : "❌ NÃO consegue"} expulsar · ${t.moderatable ? "✅ consegue" : "❌ NÃO consegue"} silenciar`
        );
        lines.push(`Administrador: ${yes(t.permissions.has(PermissionFlagsBits.Administrator))}`);
        for (const [name, part, isSpam] of [["Anti-spam", spam, true], ["Anti-link", antiLink, false]]) {
          const why = exemptReasons(part, t, channel, guild, t.user.bot, isSpam);
          lines.push(why.length ? `⚠️ ${name}: **ISENTO**, ${why.join("; ")}` : `✅ ${name}: NÃO está isento (será fiscalizado)`);
        }
      }
    } else {
      lines.push("", "Para checar um bot específico: `archeck @bot` ou `archeck ID`");
    }

    const intents = client.options.intents;
    lines.push("", `Intent de conteúdo de mensagem: ${yes(intents.has("MessageContent"))} · Membros: ${yes(intents.has("GuildMembers"))}`);
    await reply(lines.join("\n"));
  },
};
