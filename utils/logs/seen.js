const LogMarker = require("../../database/models/LogMarker");

const DAY = 24 * 60 * 60 * 1000;

// Marca uma entrada do registro de auditoria como "já virou log" (evita log duplicado depois do reinício)
function markSeen(entryId) {
  if (!entryId) return;
  LogMarker.updateOne(
    { key: `audit:${entryId}` },
    { $set: { at: new Date(), expireAt: new Date(Date.now() + 3 * DAY) } },
    { upsert: true }
  ).catch(() => {});
}

// Quais dessas entradas já viraram log
async function seenIds(ids) {
  if (!ids.length) return new Set();
  const docs = await LogMarker.find({ key: { $in: ids.map((id) => `audit:${id}`) } })
    .select("key")
    .lean();
  return new Set(docs.map((d) => d.key.slice("audit:".length)));
}

// Último momento em que o bot estava no ar
async function getHeartbeat() {
  const doc = await LogMarker.findOne({ key: "heartbeat" }).lean();
  return doc?.at ?? null;
}

function beat() {
  return LogMarker.updateOne({ key: "heartbeat" }, { $set: { at: new Date() } }, { upsert: true });
}

module.exports = { markSeen, seenIds, getHeartbeat, beat };
