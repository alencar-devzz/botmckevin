const mongoose = require("mongoose");

// ---------------------------------------------------------------------------
// OBSERVADOR DE ESCRITAS (base dos caches que deixam botões e menus rápidos)
//
// Plugin global do mongoose: depois de QUALQUER gravação num model que tenha o campo guildId
// (save, create, updateOne, findOneAndUpdate, deleteOne, insertMany, bulkWrite...), avisa quem estiver
// escutando com onWrite(). Os caches (database/getGuildConfig.js, database/leanCache.js,
// utils/categoryStatus.js) usam isso para descartar o servidor que acabou de mudar. Assim eles podem
// responder direto da memória sem nunca mostrar um dado velho depois de uma alteração feita pelo bot.
//
// Precisa ser instalado ANTES de qualquer model ser compilado (index.js chama install() na 1ª linha útil).
// Só observa: não muda nenhuma gravação nem nenhuma consulta.
// ---------------------------------------------------------------------------

const listeners = new Set();

// fn(modelName, guildId | null). guildId null = não deu para saber qual servidor, descarte tudo do model.
function onWrite(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(modelName, guildId) {
  const id = typeof guildId === "string" && guildId ? guildId : null;
  for (const fn of listeners) {
    try {
      fn(modelName, id);
    } catch (err) {
      console.error("[CACHE] Erro ao invalidar:", err?.message ?? err);
    }
  }
}

const QUERY_WRITES = [
  "updateOne",
  "updateMany",
  "replaceOne",
  "findOneAndUpdate",
  "findOneAndReplace",
  "findOneAndDelete",
  "deleteOne",
  "deleteMany",
];

function guildPlugin(schema) {
  // Só os models por servidor interessam (os de mensagens, logs, etc. não têm cache neste esquema)
  if (!schema.path("guildId")) return;

  // Documento: doc.save(), Model.create(), doc.deleteOne()
  schema.post("save", function onSave(doc) {
    const source = doc ?? this;
    emit(source?.constructor?.modelName ?? this?.constructor?.modelName, source?.guildId);
  });
  schema.post("deleteOne", { document: true, query: false }, function onDocDelete(doc) {
    const source = doc ?? this;
    emit(source?.constructor?.modelName ?? this?.constructor?.modelName, source?.guildId);
  });

  // Consultas de escrita: o servidor vem do filtro
  for (const op of QUERY_WRITES) {
    schema.post(op, { document: false, query: true }, function onQueryWrite() {
      const filter = typeof this.getFilter === "function" ? this.getFilter() : null;
      emit(this.model?.modelName, filter?.guildId);
    });
  }

  // Escritas em lote nos models (this = o model)
  schema.post("insertMany", function onInsertMany(docs) {
    const list = Array.isArray(docs) ? docs : [];
    if (!list.length) return emit(this?.modelName, null);
    for (const doc of list) emit(this?.modelName, doc?.guildId);
  });
  schema.post("bulkWrite", function onBulkWrite() {
    emit(this?.modelName, null);
  });
}

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  mongoose.plugin(guildPlugin);
}

module.exports = { install, onWrite };
