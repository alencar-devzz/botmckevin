const { MessageFlags, ContainerBuilder, TextDisplayBuilder } = require("discord.js");
const { FIELDS, resolveSettings } = require("./portariaSettings");
const { buildPortariaPayload } = require("./portariaTemplate");
const GuildConfig = require("../database/models/GuildConfig");

function scheduleDelete(message, seconds) {
  if (!seconds || seconds <= 0) return;
  setTimeout(() => message.delete().catch(() => {}), seconds * 1000);
}

// Canais configurados de uma mensagem (boas-vindas aceita até dois; sem repetidos)
function greetingChannelIds(kind, config) {
  const f = FIELDS[kind];
  return [...new Set([config[f.channel], f.channel2 ? config[f.channel2] : null].filter(Boolean))];
}

// kind: "welcome" | "leave". Retorna a primeira mensagem enviada ou null.
// Boas-vindas com dois canais: a mesma mensagem é replicada nos dois.
async function sendGreeting(kind, member, config, { force = false } = {}) {
  const f = FIELDS[kind];
  const enabled = config[f.enabled];
  if (!enabled && !force) return null;

  const channels = greetingChannelIds(kind, config)
    .map((id) => member.guild.channels.cache.get(id))
    .filter((channel) => channel?.isTextBased());
  if (!channels.length) return null;

  let first = null;
  for (const channel of channels) {
    try {
      const payload = await buildPortariaPayload(kind, member, resolveSettings(kind, config));
      // O client usa allowedMentions { parse: [] }, e aí o Discord não manda os dados do usuário junto da
      // mensagem: quem ainda não tem o membro em cache vê "@usuário-desconhecido". Listar o membro resolve o
      // nome e pinga só o membro que entrou.
      const sent = await channel.send({
        ...payload,
        allowedMentions: { users: [member.id] },
      });
      scheduleDelete(sent, config[f.delay]);
      first ??= sent;
    } catch (err) {
      console.error(`[PORTARIA] Erro ao enviar mensagem (${kind}) em ${channel.id}:`, err.message);
    }
  }
  return first;
}

// Alerta da Portaria (filtro de contas novas e proteção contra bots) no canal escolhido. Nunca lança erro.
async function sendPortariaAlert(guild, channelId, title, lines) {
  if (!channelId) return false;
  try {
    const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
    if (!channel?.isTextBased()) return false;
    await channel.send({
      components: [
        new ContainerBuilder().addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`### ${title}`),
          new TextDisplayBuilder().setContent(lines.map((line) => `-# ${line}`).join("\n"))
        ),
      ],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return true;
  } catch (err) {
    console.error("[PORTARIA] Erro ao enviar alerta:", err.message);
    return false;
  }
}

// ---------- banimento temporário (filtro de contas novas: "Banir por 30 minutos") ----------

const BAN_MINUTES = 30;
const unbanTimers = new Map(); // "guildId:userId" -> timeout

async function runUnban(client, guildId, userId) {
  unbanTimers.delete(`${guildId}:${userId}`);
  try {
    const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId).catch(() => null));
    if (guild) await guild.members.unban(userId, "Portaria: fim do banimento temporário").catch(() => {});
    await GuildConfig.updateOne({ guildId }, { $pull: { portariaUnbans: { userId } } });
  } catch (err) {
    console.error("[PORTARIA] Erro ao remover banimento temporário:", err.message);
  }
}

function scheduleUnban(client, guildId, userId, at) {
  const key = `${guildId}:${userId}`;
  clearTimeout(unbanTimers.get(key));
  const wait = Math.max(0, at - Date.now());
  // setTimeout aceita no máximo ~24 dias; o banimento dura 30 min, então está bem abaixo
  unbanTimers.set(key, setTimeout(() => runUnban(client, guildId, userId), wait));
}

// Bane por 30 minutos e guarda no banco para o desbanimento acontecer mesmo se o bot reiniciar
async function tempBan(member, reason) {
  const at = Date.now() + BAN_MINUTES * 60 * 1000;
  await member.ban({ reason, deleteMessageSeconds: 0 });
  await GuildConfig.updateOne({ guildId: member.guild.id }, { $pull: { portariaUnbans: { userId: member.id } } });
  await GuildConfig.updateOne({ guildId: member.guild.id }, { $push: { portariaUnbans: { userId: member.id, at } } });
  scheduleUnban(member.client, member.guild.id, member.id, at);
}

// Chamado no ready: retoma os desbanimentos que ficaram pendentes (os vencidos saem na hora)
async function restoreTempBans(client) {
  const docs = await GuildConfig.find({ "portariaUnbans.0": { $exists: true } }).lean();
  for (const doc of docs) {
    for (const entry of doc.portariaUnbans ?? []) scheduleUnban(client, doc.guildId, entry.userId, entry.at);
  }
}

// Retorna true se a DM foi entregue (DMs fechadas falham em silêncio)
async function sendWelcomeDm(member, config, { force = false } = {}) {
  if (!config.dmEnabled && !force) return false;
  try {
    const payload = await buildPortariaPayload("dm", member, resolveSettings("dm", config));
    await member.send(payload);
    return true;
  } catch {
    return false;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

function accountAgeDays(member) {
  return (Date.now() - member.user.createdTimestamp) / DAY_MS;
}

module.exports = {
  sendGreeting,
  sendWelcomeDm,
  accountAgeDays,
  greetingChannelIds,
  sendPortariaAlert,
  tempBan,
  restoreTempBans,
  BAN_MINUTES,
};
