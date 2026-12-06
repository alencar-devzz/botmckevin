const CallState = require("../../database/models/CallState");

// Persistência do sistema de call (Presença em call) no MongoDB.
// As escritas de um mesmo servidor acontecem em fila, na ordem em que foram pedidas.
const queues = new Map(); // guildId -> promise da última escrita

function enqueue(guildId, task) {
  const previous = queues.get(guildId) ?? Promise.resolve();
  const run = previous.then(task);
  queues.set(guildId, run.catch(() => {}));
  return run;
}

// Salva campos do estado. Nunca lança erro: devolve true/false.
async function save(guildId, fields) {
  try {
    await enqueue(guildId, () =>
      CallState.findOneAndUpdate({ guildId }, { $set: fields }, { upsert: true, setDefaultsOnInsert: true })
    );
    return true;
  } catch (err) {
    console.error("[BOTCALL] Erro ao salvar no MongoDB:", err.message);
    return false;
  }
}

// Carrega todos os estados salvos
async function loadAll() {
  const docs = await CallState.find({}).lean();
  return docs.map((doc) => ({
    guildId: doc.guildId,
    channelId: doc.channelId ?? null,
    active: Boolean(doc.active),
    stopReason: doc.stopReason ?? null,
  }));
}

module.exports = { save, loadAll };
