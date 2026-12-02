const { PermissionFlagsBits, MessageFlags, ContainerBuilder, TextDisplayBuilder } = require("discord.js");
const { getAntiRaidConfig } = require("./store");
const { sendModuleAlert, code } = require("./alert");
const { suppressMessage } = require("../logs/suppress");
const { debug } = require("./debug");
const { deleteFast } = require("./fastDelete");
const { messageText } = require("./messageText");

// Expulsão automática (mude para false se quiser desligar):
const KICK_BOTS = true; // bot que for pego spammando é expulso
const KICK_LINK_SPAMMERS = true; // humano que spammar links/convites é expulso depois de esgotar os avisos do painel (bot é expulso direto)

const HOT_MS = 60_000; // depois de punido, tudo que a pessoa/bot mandar é apagado na hora

// Anti-spam: conta mensagens por pessoa numa janela curta. O volume sozinho só pune
// se o painel permitir; por padrão exige também um sinal real de spam.

const INVITE = /(discord\.gg|discord(?:app)?\.com\/invite)\/\S+/i;
const LINK = /https?:\/\/\S+/i;

const states = new Map(); // "guild:user" -> { entries: [], warns, last }

function mentionCount(message) {
  return message.mentions.users.size + message.mentions.roles.size + (message.mentions.everyone ? 5 : 0);
}

function detectSignals(entries, s) {
  const found = [];
  if (s.signals.includes("duplicates")) {
    const seen = new Map();
    for (const e of entries) if (e.content) seen.set(e.content, (seen.get(e.content) ?? 0) + 1);
    if ([...seen.values()].some((n) => n >= 3)) found.push("duplicates");
  }
  if (s.signals.includes("mentions") && entries.some((e) => e.mentions >= s.mentionLimit)) found.push("mentions");
  if (s.signals.includes("invites") && entries.some((e) => e.invite)) found.push("invites");
  if (s.signals.includes("links") && entries.filter((e) => e.link).length >= 3) found.push("links");
  return found;
}

function isExempt(message, s) {
  const { member, guild, channel } = message;
  const authorId = message.author.id;
  if (authorId === guild.ownerId || s.exemptUsers.includes(authorId)) return true;
  if (s.exemptChannels.includes(channel.id) || (channel.parentId && s.exemptChannels.includes(channel.parentId))) return true;
  if (!member) return false; // webhook: não tem cargos nem permissões, só as exceções acima valem
  if (s.exemptRoles.length && member.roles.cache.hasAny(...s.exemptRoles)) return true;
  // Bots NÃO ganham isenção por permissão: um bot de raid costuma ter Administrador / Gerenciar mensagens.
  // Para liberar um bot de verdade, coloque-o em "usuários isentos" (ou use um cargo isento).
  if (member.user?.bot) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (s.ignoreStaff && member.permissions.has(PermissionFlagsBits.ManageMessages)) return true;
  return false;
}

// Spam por webhook (comum em bots de raid): apaga o webhook para cortar a fonte
async function killWebhook(message) {
  if (!message.webhookId) return "webhook";
  const hook = await message.fetchWebhook().catch(() => null);
  if (!hook) return "não consegui achar o webhook (falta Gerenciar webhooks?)";
  const ok = await hook.delete("Anti-Raid: spam por webhook").then(() => true).catch(() => false);
  return ok ? "webhook apagado" : "não consegui apagar o webhook (falta Gerenciar webhooks?)";
}

async function deleteFlagged(message, entries) {
  const byChannel = new Map();
  for (const e of entries) suppressMessage(e.id); // não vira "Mensagem apagada" nos logs gerais
  for (const e of entries) byChannel.set(e.channelId, [...(byChannel.get(e.channelId) ?? []), e.id]);
  for (const [channelId, ids] of byChannel) {
    const channel = message.guild.channels.cache.get(channelId);
    if (!channel?.bulkDelete) continue;
    if (ids.length === 1) await channel.messages.delete(ids[0]).catch(() => {});
    else await channel.bulkDelete(ids, true).catch(() => {});
  }
}

async function onMessage(message) {
  if (!message.guild || message.system) return;
  if (!message.member && !message.webhookId) return;
  if (message.author.id === message.client.user.id) return; // nunca se autopune

  const cfg = await getAntiRaidConfig(message.guild.id);
  const s = cfg.spam;
  if (!s.enabled) return debug("spam", "ignorado: Anti-spam está DESLIGADO no painel");
  if (isExempt(message, s)) return debug("spam", `ignorado: ${message.author.tag} está isento`);

  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const state = states.get(key) ?? { entries: [], warns: 0, last: now, hotUntil: 0 };
  const nonHuman = !!(message.author.bot || message.webhookId);

  // Já foi pego: não espera juntar de novo o limite, apaga cada mensagem nova imediatamente
  if (state.hotUntil > now && s.deleteMessages) {
    state.last = now;
    suppressMessage(message.id);
    deleteFast(message).catch(() => {});
    return;
  }

  const text = messageText(message);
  state.entries = state.entries.filter((e) => now - e.at < s.windowSec * 1000);
  state.entries.push({
    id: message.id,
    channelId: message.channelId,
    at: now,
    content: text.trim().toLowerCase().slice(0, 200),
    mentions: mentionCount(message),
    invite: INVITE.test(text),
    link: LINK.test(text),
  });
  state.last = now;
  states.set(key, state);

  if (state.entries.length < s.limit) return;

  const found = detectSignals(state.entries, s);
  // Bot e webhook são punidos só pelo volume (não precisam de "sinal"): é o caso do bot de raid
  if (s.requireSignal && !found.length && !nonHuman) return debug("spam", `volume batido (${state.entries.length}) mas sem sinal de spam; requireSignal está ligado`);

  const flagged = state.entries;
  state.entries = [];
  const linkSpam = flagged.some((e) => e.invite) || flagged.filter((e) => e.link).length >= 3;
  const willWarn = !nonHuman && state.warns < s.warnings; // humano ainda tem aviso a receber: avisa antes de expulsar
  const shouldKick = !message.webhookId && ((message.author.bot && KICK_BOTS) || (linkSpam && KICK_LINK_SPAMMERS && !willWarn));
  if (nonHuman || shouldKick) state.hotUntil = now + HOT_MS; // a partir daqui apaga tudo na hora (e não tenta expulsar duas vezes)

  if (s.deleteMessages) await deleteFlagged(message, flagged);

  // Ainda dentro dos avisos: só avisa, o aviso some sozinho
  // Bot e webhook vão direto para a punição (não leem aviso). Humano recebe os avisos do painel primeiro.
  if (willWarn) {
    state.warns++;
    const notice = await message.channel
      .send({
        components: [
          new ContainerBuilder()
            .setAccentColor(0xffffff)
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `<@${message.author.id}>, você está enviando mensagens rápido demais. Aviso ${state.warns} de ${s.warnings}.`
              )
            ),
        ],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { users: [message.author.id] },
      })
      .catch(() => null);
    if (notice) {
      suppressMessage(notice.id);
      setTimeout(() => notice.delete().catch(() => {}), s.warnSec * 1000);
    }
    return;
  }

  state.warns = 0;
  state.hotUntil = Date.now() + HOT_MS;
  let webhookResult = null;
  let ok = false;
  let kicked = false;
  if (message.webhookId) webhookResult = await killWebhook(message);
  else {
    if (shouldKick) {
      kicked = await message.member
        .kick(message.author.bot ? "Anti-Raid: bot spammando" : "Anti-Raid: spam de links")
        .then(() => true)
        .catch(() => false);
    }
    // se não deu para expulsar (ou não era caso de expulsar), cai para o timeout
    if (!kicked) ok = await message.member
      .timeout(s.timeoutMin * 60_000, "Anti-Raid: spam")
      .then(() => true)
      .catch(() => false);
  }

  await sendModuleAlert(message.guild, cfg, s.alertChannelId, {
    system: "Anti-spam",
    action: "Spam detectado",
    author: message.author,
    channel: message.channel,
    fields: [
      ["Volume", code(`${flagged.length} mensagens em ${s.windowSec}s`)],
      ["Sinais", found.length ? found.join(", ") : "só volume"],
      [
        "Resultado",
        webhookResult ??
          (kicked ? "membro expulso" : ok ? `timeout de ${s.timeoutMin} min aplicado` : "não consegui expulsar nem silenciar (cargo dele acima do meu, ou ele tem Administrador?)"),
      ],
    ],
    content: text,
  });
}

// Limpa estados antigos para não crescer sem fim
const cleaner = setInterval(() => {
  const limit = Date.now() - 10 * 60_000;
  for (const [key, state] of states) if (state.last < limit) states.delete(key);
}, 5 * 60_000);
cleaner.unref?.();

module.exports = { onMessage };
