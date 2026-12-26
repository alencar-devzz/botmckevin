const AntiRaidConfig = require("../../database/models/AntiRaidConfig");
const { DEFAULTS } = require("./defaults");

const TTL = 60_000;
const cache = new Map(); // guildId -> { cfg, at }

const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);

// Mescla o que está salvo por cima dos padrões (objetos mesclados, listas substituídas)
function merge(base, over) {
  const out = { ...base };
  for (const key of Object.keys(over ?? {})) {
    if (over[key] === undefined) continue;
    out[key] = isObject(base[key]) && isObject(over[key]) ? merge(base[key], over[key]) : over[key];
  }
  return out;
}

const toConfig = (doc) => merge(structuredClone(DEFAULTS), doc?.cfg ?? {});

// Uma única consulta por servidor ao mesmo tempo (num raid chegam centenas de mensagens juntas;
// sem isso cada uma fazia a sua própria consulta ao banco quando o cache vencia).
const inflight = new Map(); // guildId -> Promise

function load(guildId) {
  let promise = inflight.get(guildId);
  if (!promise) {
    promise = AntiRaidConfig.findOne({ guildId })
      .lean()
      .then((doc) => {
        const cfg = toConfig(doc);
        cache.set(guildId, { cfg, at: Date.now() });
        return cfg;
      })
      .finally(() => inflight.delete(guildId));
    inflight.set(guildId, promise);
  }
  return promise;
}

// Cache vencido: devolve o que já tem NA HORA e atualiza em segundo plano. Se o banco estiver lento
// (ex.: cheio de gravações durante um raid), o Anti-Raid continua apagando em vez de esperar o banco.
async function getAntiRaidConfig(guildId) {
  const hit = cache.get(guildId);
  if (hit) {
    if (Date.now() - hit.at >= TTL) load(guildId).catch(() => {});
    return hit.cfg;
  }
  return load(guildId);
}

// patch com caminhos relativos, ex.: { "core.limit": 5, "core.exemptRoles": [...] }
async function updateAntiRaidConfig(guildId, patch) {
  const $set = Object.fromEntries(Object.entries(patch).map(([path, value]) => [`cfg.${path}`, value]));
  const doc = await AntiRaidConfig.findOneAndUpdate(
    { guildId },
    { $set },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

module.exports = { getAntiRaidConfig, updateAntiRaidConfig };
