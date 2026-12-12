const { AuditLogEvent } = require("discord.js");
const { activeCategory, deliver } = require("./send");
const { code, userChip, executorChip, stamp, field, group } = require("./format");
const { markSeen, seenIds, getHeartbeat, beat } = require("./seen");

// O Discord não reenvia eventos que aconteceram com o bot desligado/reiniciando. O que dá para recuperar
// é o que fica no registro de auditoria: banimentos, desbanimentos, expulsões e bots adicionados.
// Ao ligar, o bot lê as entradas do período em que esteve fora e envia as logs que faltaram.
// (Mensagens apagadas/editadas não ficam no registro de auditoria, então essas não dá para recuperar.)

const MARGIN_MS = 60_000; // volta um pouco antes da última batida, para não perder nada na virada
const MAX_LOOKBACK_MS = 12 * 60 * 60 * 1000;
const PER_TYPE = 15; // por tipo e por servidor, para um reinício longo não inundar o canal
const HEARTBEAT_MS = 30_000;

const TYPES = [
  { type: AuditLogEvent.MemberBanAdd, kind: "ban" },
  { type: AuditLogEvent.MemberBanRemove, kind: "unban" },
  { type: AuditLogEvent.MemberKick, kind: "kick" },
  { type: AuditLogEvent.BotAdd, kind: "botadd" },
];

async function userOf(client, entry) {
  if (entry.target?.username) return entry.target;
  return client.users.fetch(entry.targetId).catch(() => null);
}

async function sendEntry(guild, kind, entry) {
  const user = await userOf(guild.client, entry);
  if (!user) return;
  const isBot = Boolean(user.bot);

  // Bots vão para o canal de Logs de bots; as pessoas, para a categoria de cada ação
  let category;
  let title;
  if (kind === "botadd") {
    category = "bots";
    title = "Bot adicionado ao servidor";
  } else if (kind === "ban") {
    category = isBot ? "bots" : "banimentos";
    title = isBot ? "Bot banido" : "Membro banido";
  } else if (kind === "unban") {
    category = "banimentos";
    title = "Membro desbanido";
  } else {
    category = isBot ? "bots" : "expulsoes";
    title = isBot ? "Bot expulso" : "Membro expulso";
  }

  const cfg = await activeCategory(guild, category, category === "bots" ? false : isBot);
  if (!cfg) return;

  const details = [field("Tag", code(user.username)), field("ID", code(user.id))];
  if (kind !== "botadd") details.push(field("Motivo", entry.reason ?? "Não informado"));
  details.push(field("Ocorreu em", stamp(entry.createdTimestamp)), field("Aviso", "Registrado depois do reinício do bot"));

  const ok = await deliver(guild, cfg, {
    title,
    thumbnail: user.displayAvatarURL?.(),
    items: [
      group(isBot ? "Bot" : "Usuário", [userChip(user)]),
      group("Detalhes", details),
      field(kind === "botadd" ? "Adicionado por" : "Por", executorChip(entry)),
    ],
  });
  if (ok) markSeen(entry.id);
}

async function catchUpGuild(guild, since, until) {
  for (const { type, kind } of TYPES) {
    let logs;
    try {
      logs = await guild.fetchAuditLogs({ type, limit: 50 });
    } catch {
      return; // sem permissão de ver o registro de auditoria
    }
    const fresh = [...logs.entries.values()]
      .filter((e) => e.createdTimestamp > since && e.createdTimestamp < until)
      .sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    if (!fresh.length) continue;

    const seen = await seenIds(fresh.map((e) => e.id));
    const missing = fresh.filter((e) => !seen.has(e.id)).slice(0, PER_TYPE);
    for (const entry of missing) {
      try {
        await sendEntry(guild, kind, entry);
      } catch (err) {
        console.error("[LOGS] Erro ao recuperar uma log depois do reinício:", err.message);
      }
    }
  }
}

// Chamado depois que o bot liga
async function catchUp(client) {
  const until = Date.now();
  const last = await getHeartbeat();
  await beat();
  if (!last) return; // primeira vez com este recurso: só começa a marcar

  const since = Math.max(new Date(last).getTime() - MARGIN_MS, until - MAX_LOOKBACK_MS);
  for (const guild of client.guilds.cache.values()) {
    try {
      await catchUpGuild(guild, since, until);
    } catch (err) {
      console.error(`[LOGS] Erro ao recuperar logs do servidor ${guild.id}:`, err.message);
    }
  }
}

// Marca de tempos em tempos que o bot está no ar (usada para saber de quando recuperar)
function startCatchUp(client) {
  setTimeout(() => catchUp(client).catch((err) => console.error("[LOGS] Erro na recuperação de logs:", err.message)), 8000).unref?.();
  setInterval(() => beat().catch(() => {}), HEARTBEAT_MS).unref?.();
}

module.exports = { startCatchUp, catchUp };
