const CallPresenceConfig = require("../../database/models/CallPresenceConfig");

// Limites da rotação de status (o painel e o modal usam os mesmos valores)
const LIMITS = {
  minInterval: 60, // segundos
  maxInterval: 3600, // segundos
  maxStatuses: 10,
  maxStatusLength: 120, // por texto (o Discord aceita até 500 já com os números no lugar dos placeholders)
};

const DEFAULT_STATUSES = ["{members} membros no servidor", "{in_call} pessoas em call"];

const TTL = 60_000;
const cache = new Map(); // guildId -> { cfg, at }

const int = (value, fallback, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

function cleanStatuses(list) {
  return (Array.isArray(list) ? list : [])
    .map((line) => String(line ?? "").trim().slice(0, LIMITS.maxStatusLength))
    .filter(Boolean)
    .slice(0, LIMITS.maxStatuses);
}

function toConfig(doc) {
  const statuses = cleanStatuses(doc?.statuses);
  return {
    channelId: doc?.channelId || null,
    statusEnabled: doc?.statusEnabled ?? false,
    statuses: statuses.length ? statuses : [...DEFAULT_STATUSES],
    intervalSec: int(doc?.intervalSec, 60, LIMITS.minInterval, LIMITS.maxInterval),
  };
}

async function getCallPresenceConfig(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.cfg;
  const doc = await CallPresenceConfig.findOne({ guildId }).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

async function updateCallPresenceConfig(guildId, patch) {
  const doc = await CallPresenceConfig.findOneAndUpdate(
    { guildId },
    { $set: patch },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

// Servidores com a rotação de status ligada (usado ao iniciar o bot)
async function listStatusEnabledGuilds() {
  const docs = await CallPresenceConfig.find({ statusEnabled: true }, { guildId: 1 }).lean();
  return docs.map((doc) => doc.guildId);
}

module.exports = {
  LIMITS,
  DEFAULT_STATUSES,
  cleanStatuses,
  getCallPresenceConfig,
  updateCallPresenceConfig,
  listStatusEnabledGuilds,
};
