const { PermissionFlagsBits, MessageFlags, ContainerBuilder, TextDisplayBuilder, EmbedBuilder } = require("discord.js");
const { getAntiRaidConfig } = require("./store");
const { sendModuleAlert } = require("./alert");
const { AL_TYPES, AL_PUNISH } = require("./defaults");
const { extractLinks, matchesAny, isResolvableInvite, findWrapped } = require("./linkTools");
const { suppressMessage } = require("../logs/suppress");
const { debug } = require("./debug");
const { deleteFast } = require("./fastDelete");
const { messageText } = require("./messageText");
const { userBlock, channelBlock, codeBlock, code } = require("../logs/format");

// Anti-link: apaga mensagens com links proibidos conforme o painel.
// Padrão: só convites de outros servidores. Ordem de decisão para cada link:
//   1. domínio liberado        -> passa
//   2. domínio bloqueado       -> apaga
//   3. tipo liberado           -> passa
//   4. modo (convites / todos / tipos escolhidos) decide
//   5. convite do próprio servidor ou de servidor parceiro -> passa

// ---------- Consulta de convites (para saber de qual servidor é) ----------
const inviteCache = new Map(); // código -> { guildId, at, ttl }
const INVITE_TTL = 10 * 60_000; // convite válido
const INVALID_TTL = 2 * 60_000; // convite inválido ou expirado
const ERROR_TTL = 15_000; // falha momentânea (rede, limite de requisições)

async function resolveInviteGuild(client, code) {
  const hit = inviteCache.get(code);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.guildId;

  let guildId = null;
  let ttl = INVITE_TTL;
  try {
    const invite = await Promise.race([
      client.fetchInvite(code),
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "TIMEOUT" })), 2500)),
    ]);
    guildId = invite.guild?.id ?? null;
  } catch (err) {
    ttl = err?.code === 10006 ? INVALID_TTL : ERROR_TTL;
  }

  if (inviteCache.size > 2000) inviteCache.clear();
  inviteCache.set(code, { guildId, at: Date.now(), ttl });
  return guildId;
}

// ---------- Decisão ----------
function isScoped(a, type) {
  if (a.mode === "all") return true;
  if (a.mode === "custom") return a.blockTypes.includes(type);
  return type === "invite"; // "invites" (padrão)
}

// Devolve um texto com o motivo se o link deve ser apagado, ou null se pode ficar
// skipResolve: pula a consulta do convite na API (usado só contra quem já está spammando: apaga direto)
async function judge(link, a, guild, { skipResolve = false } = {}) {
  if (matchesAny(a.allowedDomains, link)) return null;
  if (matchesAny(a.blockedDomains, link)) return "domínio bloqueado";
  if (a.allowedTypes.includes(link.type)) return null;
  if (!isScoped(a, link.type)) return null;

  if (!skipResolve && isResolvableInvite(link) && (a.allowOwnInvites || a.allowedGuilds.length)) {
    if (a.allowOwnInvites && guild.vanityURLCode && link.code.toLowerCase() === guild.vanityURLCode.toLowerCase()) return null;
    const guildId = await resolveInviteGuild(guild.client, link.code);
    if (guildId) {
      if (a.allowOwnInvites && guildId === guild.id) return null;
      if (a.allowedGuilds.some((g) => g.id === guildId)) return null;
    }
  }
  return AL_TYPES[link.type]?.label ?? "link";
}

// ---------- Exceções ----------
function isExempt(message, member, a) {
  const { guild, channel } = message;
  const authorId = message.author.id;
  if (authorId === guild.ownerId || a.exemptUsers.includes(authorId)) return true;

  // canal, categoria do canal e, em threads, o canal pai e a categoria dele
  const places = [channel.id, channel.parentId, channel.parent?.parentId].filter(Boolean);
  if (places.some((id) => a.exemptChannels.includes(id))) return true;

  if (!member) return false; // webhook: só as exceções de usuário/canal acima valem
  if (a.exemptRoles.length && member.roles.cache.hasAny(...a.exemptRoles)) return true;
  // Bots não ganham isenção por permissão (bot de raid costuma ter Administrador); use "usuários isentos" para liberar um bot.
  if (member.user?.bot) return false;
  if (a.ignoreStaff && member.permissions.has(PermissionFlagsBits.ManageMessages)) return true;
  return false;
}

// ---------- Aviso e punição ----------
const strikes = new Map(); // "guild:user" -> [timestamps]
const noticeCooldown = new Map(); // "guild:user" -> timestamp
const permWarned = new Map(); // guildId -> timestamp
const NOTICE_GAP = 4_000;
const LOG_GAP = 8_000; // no máximo 1 log por pessoa a cada 8s (num raid, 1 log por mensagem trava tudo)
const kicking = new Map(); // botId -> quando tentou expulsar (evita expulsar várias vezes durante o raid)
const logGap = new Map(); // "guild:user" -> { at, skipped }
const PERM_GAP = 10 * 60_000;

function joinNouns(types) {
  const nouns = [...new Set(types.map((t) => (t === "wrapped" ? "textos entre símbolos proibidos" : AL_TYPES[t]?.noun ?? "links")))];
  if (nouns.length <= 1) return nouns[0] ?? "links";
  return `${nouns.slice(0, -1).join(", ")} e ${nouns.at(-1)}`;
}

function renderMessage(template, userId, types) {
  return String(template || "{user}, não é permitido enviar {tipo} aqui.")
    .replaceAll("{user}", `<@${userId}>`)
    .replaceAll("{tipo}", joinNouns(types))
    .slice(0, 500);
}

async function sendNotice(message, a, types) {
  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  if (now - (noticeCooldown.get(key) ?? 0) < NOTICE_GAP) return;
  noticeCooldown.set(key, now);

  const content = renderMessage(a.message, message.author.id, types);
  const allowedMentions = { users: [message.author.id] };
  let payload;
  if (a.noticeFormat === "embed") {
    payload = { embeds: [new EmbedBuilder().setColor(0xff0000).setDescription(content)], allowedMentions };
  } else if (a.noticeFormat === "text") {
    payload = { content, allowedMentions };
  } else {
    payload = {
      components: [new ContainerBuilder().setAccentColor(0xff0000).addTextDisplayComponents(new TextDisplayBuilder().setContent(content))],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions,
    };
  }

  const notice = await message.channel.send(payload).catch(() => null);
  if (notice) {
    suppressMessage(notice.id); // o aviso some sozinho e não vira "Mensagem apagada" nos logs
    setTimeout(() => notice.delete().catch(() => {}), (a.noticeSec || 8) * 1000);
  }
}

async function punish(member, a) {
  const reason = "Anti-Raid: links proibidos";
  try {
    if (a.punishment === "timeout") {
      if (!member.moderatable) return "não consegui silenciar (cargo dele acima do meu?)";
      await member.timeout(a.timeoutMin * 60_000, reason);
      return `timeout de ${a.timeoutMin} min aplicado`;
    }
    if (a.punishment === "kick") {
      if (!member.kickable) return "não consegui expulsar (cargo dele acima do meu?)";
      await member.kick(reason);
      return "membro expulso";
    }
    if (a.punishment === "ban") {
      if (!member.bannable) return "não consegui banir (cargo dele acima do meu?)";
      await member.ban({ reason, deleteMessageSeconds: 0 });
      return "membro banido";
    }
  } catch {
    return "o Discord recusou a punição";
  }
  return null;
}

// Conta mais uma infração e diz se passou do limite
function addStrike(message, a) {
  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const list = (strikes.get(key) ?? []).filter((t) => now - t < a.strikeWindowMin * 60_000);
  list.push(now);
  if (list.length >= a.strikeLimit) {
    strikes.delete(key);
    return { count: list.length, reached: true };
  }
  strikes.set(key, list);
  return { count: list.length, reached: false };
}

// Webhook não tem membro para punir: corta a fonte apagando o webhook
async function killWebhook(message) {
  const hook = await message.fetchWebhook().catch(() => null);
  if (!hook) return "não consegui achar o webhook (falta Gerenciar webhooks?)";
  const ok = await hook.delete("Anti-Raid: links proibidos").then(() => true).catch(() => false);
  return ok ? "webhook apagado" : "não consegui apagar o webhook (falta Gerenciar webhooks?)";
}

const inline = (text, max = 90) => `\`${String(text).replace(/`/g, "'").slice(0, max)}\``;

// ---------- Entrada principal ----------
async function onMessage(message) {
  if (!message.guild || !message.author || message.system) return;
  if (message.author.id === message.client.user.id) return; // nunca se autopune
  const text = messageText(message);
  if (!text) return;

  const cfg = await getAntiRaidConfig(message.guild.id);
  const a = cfg.antiLink;
  if (!a.enabled) return debug("link", "ignorado: Anti-link está DESLIGADO no painel");

  const links = extractLinks(text, { bare: a.bareDomains });
  const angles = a.wrappers?.length ? findWrapped(text, a.wrappers) : [];
  if (!links.length && !angles.length) return debug("link", "ignorado: nenhum link encontrado na mensagem");

  // webhook não é membro: segue sem member (não dá para punir, mas a mensagem é apagada)
  const member = message.webhookId
    ? null
    : (message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null)));
  if (!member && !message.webhookId) return;
  if (isExempt(message, member, a)) return debug("link", `ignorado: ${message.author.tag} está isento`);

  const blocked = [];
  const strikeKey = `${message.guild.id}:${message.author.id}`;
  // Bots e webhooks também passam pela lista de servidores parceiros; só quem já tem infração é apagado direto
  const skipResolve = !!strikes.get(strikeKey)?.length;
  const judged = await Promise.all(links.slice(0, 15).map((link) => judge(link, a, message.guild, { skipResolve })));
  judged.forEach((why, i) => {
    if (why) blocked.push({ link: links[i], why });
  });
  for (const raw of angles.slice(0, 5)) {
    blocked.push({ link: { raw, type: "wrapped" }, why: "texto entre símbolos" });
  }
  if (!blocked.length) return debug("link", "ignorado: links liberados pelo modo/lista do painel");

  const types = [...new Set(blocked.map((b) => b.link.type))];

  // 1) apaga
  let deleted = true;
  suppressMessage(message.id); // quem avisa é só o log do Anti-link, o log geral de mensagens fica quieto
  try {
    await deleteFast(message);
  } catch (err) {
    if (err?.code === 10008) return; // já foi apagada (por outro módulo ou pela própria pessoa)
    deleted = false;
    const last = permWarned.get(message.guild.id) ?? 0;
    if (Date.now() - last > PERM_GAP) {
      permWarned.set(message.guild.id, Date.now());
      await sendModuleAlert(message.guild, cfg, a.alertChannelId, {
        system: "Anti-link",
        action: "Não consegui apagar",
        author: message.author,
        channel: message.channel,
        fields: [["Mensagem ID", code(message.id)], "O bot precisa de **Gerenciar mensagens** e **Ver canal** neste canal."],
        color: 0xff0000,
      });
    }
  }

  // 2) avisa
  // Bot e webhook não leem aviso: só humano recebe
  if (deleted && a.notify && !message.author.bot && !message.webhookId) await sendNotice(message, a, types);

  // 3) conta a infração e pune se passou do limite
  let punishment = null;
  let count = 0;
  if (member?.user?.bot && !kicking.has(member.id)) {
    // Bot mandando link proibido: expulsa na hora, sem esperar o limite de infrações
    kicking.set(member.id, Date.now());
    punishment = member.kickable
      ? await member.kick("Anti-Raid: bot mandando links proibidos").then(() => "bot expulso", () => "o Discord recusou a expulsão")
      : "não consegui expulsar o bot (cargo dele acima do meu?)";
  } else if (deleted && a.punishment !== "none") {
    const strike = addStrike(message, a);
    count = strike.count;
    if (strike.reached) punishment = member ? await punish(member, a) : await killWebhook(message);
  }

  // 4) registra
  const logKey = `${message.guild.id}:${message.author.id}`;
  const lastLog = logGap.get(logKey) ?? { at: 0, skipped: 0 };
  const logNow = Date.now() - lastLog.at >= LOG_GAP;
  if (!logNow) logGap.set(logKey, { at: lastLog.at, skipped: lastLog.skipped + 1 });
  if (a.logEnabled && deleted && logNow) {
    logGap.set(logKey, { at: Date.now(), skipped: 0 });
    const shown = blocked.slice(0, 4).map((b) => `${inline(b.link.raw)} · ${b.why}`);
    if (blocked.length > 4) shown.push(`e mais ${blocked.length - 4} link(s)`);
    await sendModuleAlert(message.guild, cfg, a.alertChannelId, {
      system: "Anti-link",
      action: "Mensagem apagada",
      author: message.author,
      channel: message.channel,
      fields: [
        ["Mensagem ID", code(message.id)],
        ...(lastLog.skipped ? [["Também apagadas", `${code(String(lastLog.skipped))} mensagem(ns) desde o último log`]] : []),
        ["Motivo", shown.join("\n")],
        ...(a.punishment !== "none"
          ? [["Infrações", `${code(`${count} de ${a.strikeLimit}`)} (${AL_PUNISH[a.punishment].label.toLowerCase()})`]]
          : []),
        ...(punishment ? [["Punição", punishment]] : []),
      ],
      content: text,
    });
  }
}

// Limpa estados antigos para não crescer sem fim
const cleaner = setInterval(() => {
  const now = Date.now();
  for (const [key, list] of strikes) if (!list.length || now - list.at(-1) > 3 * 3600_000) strikes.delete(key);
  for (const [id, at] of kicking) if (now - at > 60_000) kicking.delete(id);
  for (const [key, v] of logGap) if (now - v.at > 60_000) logGap.delete(key);
  for (const [key, at] of noticeCooldown) if (now - at > 60_000) noticeCooldown.delete(key);
  for (const [code, hit] of inviteCache) if (now - hit.at > hit.ttl) inviteCache.delete(code);
}, 5 * 60_000);
cleaner.unref?.();

module.exports = { onMessage, judge, resolveInviteGuild };
