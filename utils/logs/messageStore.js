const LoggedMessage = require("../../database/models/LoggedMessage");

// Quanto tempo cada mensagem fica guardada no Mongo (depois disso ela é apagada automaticamente)
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias
const MAX_CONTENT = 4000;

// Converte a mensagem do Discord no documento que vai pro Mongo (null se não for uma mensagem de servidor)
function toDoc(message) {
  if (!message?.guildId || !message.author || message.system) return null;
  return {
    messageId: message.id,
    guildId: message.guildId,
    channelId: message.channelId,
    authorId: message.author.id,
    authorUsername: message.author.username,
    authorBot: Boolean(message.author.bot),
    content: String(message.content ?? "").slice(0, MAX_CONTENT),
    attachments: [...(message.attachments?.values() ?? [])].map((a) => ({ name: a.name, url: a.url })),
    expireAt: new Date(Date.now() + RETENTION_MS),
  };
}

// As gravações vão em lote (1 requisição para várias mensagens). Uma gravação por mensagem engarrafa o Mongo
// durante um raid e atrasa tudo que depende do banco, inclusive o Anti-Raid.
const pending = new Map(); // messageId -> documento ainda não gravado
let timer = null;
let writing = Promise.resolve(); // gravações em andamento
const BATCH_MS = 250;
const BATCH_MAX = 500;

async function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!pending.size) return;
  const docs = [...pending.values()];
  pending.clear();
  try {
    const write = LoggedMessage.bulkWrite(
      docs.map((doc) => ({ updateOne: { filter: { messageId: doc.messageId }, update: { $set: doc }, upsert: true } })),
      { ordered: false }
    );
    writing = Promise.allSettled([writing, write]);
    await write;
  } catch (err) {
    console.error("[LOGS] Erro ao salvar mensagens no Mongo:", err.message);
  }
}

// Salva uma mensagem nova (nunca lança erro: o log não pode derrubar o bot)
async function saveMessage(message) {
  try {
    const doc = toDoc(message);
    if (!doc) return;
    pending.set(doc.messageId, doc);
    if (pending.size >= BATCH_MAX) return flush();
    if (!timer) {
      timer = setTimeout(() => flush(), BATCH_MS);
      timer.unref?.();
    }
  } catch (err) {
    console.error("[LOGS] Erro ao salvar mensagem no Mongo:", err.message);
  }
}

// Busca o que foi salvo de uma mensagem (null se não existir)
async function getStored(messageId) {
  try {
    await flush();
    return await LoggedMessage.findOne({ messageId }).lean();
  } catch (err) {
    console.error("[LOGS] Erro ao ler mensagem do Mongo:", err.message);
    return null;
  }
}

// Busca várias de uma vez (apagamento em massa) -> Map messageId -> doc
async function getManyStored(ids) {
  try {
    await flush();
    const docs = await LoggedMessage.find({ messageId: { $in: ids } }).lean();
    return new Map(docs.map((d) => [d.messageId, d]));
  } catch (err) {
    console.error("[LOGS] Erro ao ler mensagens do Mongo:", err.message);
    return new Map();
  }
}

// Atualiza o texto de uma mensagem editada e devolve como ela estava ANTES (null se não estava salva)
async function swapContent(message) {
  try {
    await flush();
    const doc = toDoc(message);
    if (!doc) return null;
    return await LoggedMessage.findOneAndUpdate(
      { messageId: doc.messageId },
      { $set: doc },
      { upsert: true, returnDocument: "before" }
    ).lean();
  } catch (err) {
    console.error("[LOGS] Erro ao atualizar mensagem no Mongo:", err.message);
    return null;
  }
}

function removeStored(ids) {
  const list = Array.isArray(ids) ? ids : [ids];
  for (const id of list) pending.delete(id); // ainda não tinha sido gravada: nem grava
  LoggedMessage.deleteMany({ messageId: { $in: list } }).catch((err) =>
    console.error("[LOGS] Erro ao apagar mensagem do Mongo:", err.message)
  );
}

// Apaga tudo que foi salvo de um canal ou tópico (usado quando um ticket é finalizado)
async function removeStoredByChannel(channelId) {
  try {
    for (const [id, doc] of pending) if (doc.channelId === channelId) pending.delete(id);
    await writing; // espera o lote que já está indo pro Mongo, senão ele recriaria as mensagens
    await LoggedMessage.deleteMany({ channelId });
  } catch (err) {
    console.error("[LOGS] Erro ao apagar mensagens do canal no Mongo:", err.message);
  }
}

// Usuário "de mentira" montado a partir do que foi salvo, para quando o Discord não entrega o autor
function authorFromStored(stored) {
  if (!stored) return null;
  return {
    id: stored.authorId,
    username: stored.authorUsername,
    bot: stored.authorBot,
  };
}

module.exports = { saveMessage, getStored, getManyStored, swapContent, removeStored, removeStoredByChannel, authorFromStored };
