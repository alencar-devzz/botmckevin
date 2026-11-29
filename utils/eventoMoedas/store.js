const EventoMoedas = require("../../database/models/EventoMoedas");

// ---- leitura ----

/** Devolve a config do servidor (cria se não existir). */
async function getConfig(guildId) {
  let doc = await EventoMoedas.findOne({ guildId }).lean();
  if (!doc) {
    doc = await EventoMoedas.create({ guildId });
    return doc.toObject ? doc.toObject() : doc;
  }
  return doc;
}

// ---- gravação ----

/** Atualiza campos arbitrários com $set (aceita dot-notation). */
async function updateConfig(guildId, patch) {
  return EventoMoedas.findOneAndUpdate(
    { guildId },
    { $set: patch },
    { new: true, upsert: true }
  ).lean();
}

/** Reseta o estado do evento ativo (sem apagar a configuração). */
async function clearActive(guildId) {
  return EventoMoedas.findOneAndUpdate(
    { guildId },
    { $set: { activeMessageId: "", activeChannelId: "", activeAt: null, participants: [] } },
    { new: true }
  ).lean();
}

/** Adiciona um userId aos participantes (sem duplicar). */
async function addParticipant(guildId, userId) {
  return EventoMoedas.findOneAndUpdate(
    { guildId },
    { $addToSet: { participants: userId } },
    { new: true }
  ).lean();
}

module.exports = { getConfig, updateConfig, clearActive, addParticipant };
