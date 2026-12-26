const AusentesConfig = require("../../database/models/AusentesConfig");

const TTL = 60_000;
const cache = new Map(); // guildId -> { cfg, at }

const ids = (list) => [...new Set((Array.isArray(list) ? list : []).map(String))];
const int = (value, fallback, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

function toConfig(doc) {
  return {
    enabled: doc?.enabled ?? true,
    channelId: doc?.channelId || null,
    blockMic: doc?.blockMic ?? true,
    blockAudio: doc?.blockAudio ?? true,
    exemptRoles: ids(doc?.exemptRoles),
    exemptAdmins: doc?.exemptAdmins ?? false,
    disconnectAfter: int(doc?.disconnectAfter, 0, 0, 1440),
    logJoin: doc?.logJoin ?? true,
    logLeave: doc?.logLeave ?? true,
  };
}

async function getAusentesConfig(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.cfg;
  const doc = await AusentesConfig.findOne({ guildId }).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

async function updateAusentesConfig(guildId, patch) {
  const doc = await AusentesConfig.findOneAndUpdate(
    { guildId },
    { $set: patch },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

// Apaga o documento: tudo volta ao padrão
async function resetAusentesConfig(guildId) {
  await AusentesConfig.deleteOne({ guildId });
  const cfg = toConfig(null);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

module.exports = { getAusentesConfig, updateAusentesConfig, resetAusentesConfig };
