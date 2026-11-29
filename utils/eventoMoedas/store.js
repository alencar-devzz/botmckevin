const EventoMoedas = require("../../database/models/EventoMoedas");
const { newBlock, LAYOUTS } = require("../msgBuilder/store");
const { TARGETS } = require("./defaults");

// ---- leitura ----

/**
 * Textos antigos do ganhador (winText/winColor) passam para o winBlock uma única vez,
 * para o editor novo enxergar o que já estava configurado.
 */
async function migrateLegacy(doc) {
  if (!doc.winText && !doc.winColor) return doc;
  const patch = { winText: "", winColor: null };
  if (doc.winText && !doc.winBlock?.text) patch["winBlock.text"] = doc.winText;
  if (doc.winColor && !doc.winBlock?.color) patch["winBlock.color"] = doc.winColor;
  return (await EventoMoedas.findOneAndUpdate({ guildId: doc.guildId }, { $set: patch }, { new: true }).lean()) ?? doc;
}

/** Devolve a config do servidor (cria se não existir). */
async function getConfig(guildId) {
  let doc = await EventoMoedas.findOne({ guildId }).lean();
  if (!doc) {
    doc = await EventoMoedas.create({ guildId });
    return doc.toObject ? doc.toObject() : doc;
  }
  return migrateLegacy(doc);
}

/** Bloco (texto, imagem, miniatura, formato, cor...) de "embed" ou "win", já com os padrões aplicados. */
function getBlock(config, target) {
  const field = TARGETS[target]?.field ?? "block";
  const raw = config?.[field] ?? {};
  const block = { ...newBlock(), ...raw, buttons: [] };
  if (!LAYOUTS[block.layout]) block.layout = "box";
  block.text = String(block.text ?? "");
  block.wide = Boolean(block.wide);
  return block;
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

module.exports = { getConfig, getBlock, updateConfig, clearActive, addParticipant };
