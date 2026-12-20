const { onWrite } = require("./writeWatch");

// ---------------------------------------------------------------------------
// LEITURA EM CACHE DO DOCUMENTO DE UM SERVIDOR (Model.findOne({ guildId }).lean())
//
// Cada clique de botão/menu do /menu costumava ir ao MongoDB (uma ida e volta de rede) só para ler a
// configuração antes de redesenhar a tela. Aqui a leitura fica na memória:
//   · gravou no model (qualquer caminho do mongoose) -> database/writeWatch.js descarta na hora o servidor;
//   · o cache só vence por segurança (TTL): quando vence, devolve o que tem e atualiza em segundo plano;
//   · várias leituras ao mesmo tempo viram uma consulta só;
//   · quem chama recebe uma CÓPIA (igual a uma consulta nova): mexer no resultado nunca suja o cache.
// ---------------------------------------------------------------------------

const TTL = 60_000;
const MAX_ENTRIES = 2000;

const stores = new Map(); // modelName -> { cache: Map(guildId -> { doc, at }), inflight: Map, version: Map, epoch }

function storeOf(modelName) {
  let store = stores.get(modelName);
  if (!store) {
    store = { cache: new Map(), inflight: new Map(), version: new Map(), epoch: 0 };
    stores.set(modelName, store);
  }
  return store;
}

onWrite((modelName, guildId) => {
  const store = stores.get(modelName);
  if (!store) return;
  if (guildId) {
    store.cache.delete(guildId);
    store.version.set(guildId, (store.version.get(guildId) ?? 0) + 1);
  } else {
    store.cache.clear();
    store.epoch += 1;
  }
});

const isPlain = (value) => {
  const proto = value && typeof value === "object" ? Object.getPrototypeOf(value) : undefined;
  return proto === Object.prototype || proto === null;
};

// Cópia profunda só de objetos simples e listas; Date é recriada e o resto (ObjectId, Buffer) é compartilhado
function cloneLean(value) {
  if (Array.isArray(value)) return value.map(cloneLean);
  if (value instanceof Date) return new Date(value.getTime());
  if (isPlain(value)) {
    const out = {};
    for (const key of Object.keys(value)) out[key] = cloneLean(value[key]);
    return out;
  }
  return value;
}

function load(Model, store, guildId) {
  let promise = store.inflight.get(guildId);
  if (promise) return promise;

  // Se alguém gravar enquanto a consulta está no ar, o resultado dela pode ser velho: não vai para o cache
  const version = store.version.get(guildId) ?? 0;
  const epoch = store.epoch;

  promise = Model.findOne({ guildId })
    .lean()
    .then((doc) => {
      if (store.epoch === epoch && (store.version.get(guildId) ?? 0) === version) {
        store.cache.delete(guildId);
        store.cache.set(guildId, { doc, at: Date.now() });
        while (store.cache.size > MAX_ENTRIES) store.cache.delete(store.cache.keys().next().value);
      }
      return doc;
    })
    .finally(() => store.inflight.delete(guildId));

  store.inflight.set(guildId, promise);
  return promise;
}

// Documento completo (ou null) do servidor, como Model.findOne({ guildId }).lean()
async function getLean(Model, guildId) {
  const store = storeOf(Model.modelName);
  const hit = store.cache.get(guildId);
  if (hit) {
    if (Date.now() - hit.at >= TTL) load(Model, store, guildId).catch(() => {});
    return cloneLean(hit.doc);
  }
  return cloneLean(await load(Model, store, guildId));
}

// Aquece o cache sem esperar (ex.: ao abrir o /menu)
function warm(Model, guildId) {
  const store = storeOf(Model.modelName);
  if (!store.cache.has(guildId)) load(Model, store, guildId).catch(() => {});
}

module.exports = { getLean, warm, cloneLean };
