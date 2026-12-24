const { actorOf } = require("./actor");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// O Discord junta apagamentos seguidos do mesmo executor/alvo/canal na MESMA entrada (só aumenta extra.count)
// e não muda o horário dela. Por isso lembramos a contagem de cada entrada: se subiu, é um apagamento novo.
const seenCounts = new Map(); // entryId -> extra.count

// Se o autor foi o nosso bot a pedido de alguém, o log mostra essa pessoa
function withActor(guild, entry) {
  if (entry.executor?.id !== guild.client.user.id) return entry;
  const user = actorOf(entry.targetId);
  if (!user) return entry;
  return Object.assign(Object.create(Object.getPrototypeOf(entry)), entry, { executor: user });
}

// Procura no registro de auditoria quem fez a ação. Retorna null se não achar (ou sem permissão).
async function findAudit(guild, types, targetId, { match, maxAge = 15000, tries = 2, delay = 1000 } = {}) {
  const wanted = Array.isArray(types) ? types : [types];

  for (let attempt = 0; attempt < tries; attempt++) {
    await sleep(delay);
    try {
      const logs = await guild.fetchAuditLogs({
        type: wanted.length === 1 ? wanted[0] : undefined,
        limit: 10,
      });
      const isFresh = (e) => {
        if (Date.now() - e.createdTimestamp <= maxAge) return true;
        const count = e.extra?.count;
        return typeof count === "number" && count > (seenCounts.get(e.id) ?? Infinity);
      };
      const entry = logs.entries.find(
        (e) => wanted.includes(e.action) && (!targetId || e.targetId === targetId) && isFresh(e) && (!match || match(e))
      );
      if (seenCounts.size > 1000) seenCounts.clear();
      for (const e of logs.entries.values()) {
        if (typeof e.extra?.count === "number") seenCounts.set(e.id, e.extra.count);
      }
      if (entry) return withActor(guild, entry);
    } catch {
      return null; // sem permissão de ver o registro de auditoria
    }
  }
  return null;
}

const executorText = (entry) => (entry?.executor ? `<@${entry.executor.id}>` : "`Desconhecido`");

// "Manual" = pessoa; "Bot" = o próprio bot; vazio = não identificado
function originLabel(entry, client) {
  if (!entry?.executor) return "";
  return entry.executor.id === client.user.id ? " (Bot)" : " (Manual)";
}

module.exports = { findAudit, executorText, originLabel };
