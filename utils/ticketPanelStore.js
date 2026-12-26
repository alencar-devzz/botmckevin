const mongoose = require("mongoose");
const TicketPanel = require("../database/models/TicketPanel");
const TicketConfig = require("../database/models/TicketConfig");
const {
  PANEL_IMAGE,
  resolvePanel,
  defaultOptions,
} = require("./ticketSettings");

const { onWrite } = require("../database/writeWatch");
const { cloneLean } = require("../database/leanCache");

const migrations = new Map(); // guildId -> Promise (evita migrar duas vezes ao mesmo tempo)

// ---------------------------------------------------------------------------
// CACHE DOS PAINÉIS DE TICKET
// listPanels/getPanel rodam em quase todo clique da configuração de tickets (/menu > Moderação > Tickets).
// Ficam na memória e qualquer gravação no TicketPanel/TicketConfig (database/writeWatch.js) descarta o servidor
// na hora, então a tela nunca mostra um painel velho. O TTL é só uma segurança extra.
// ---------------------------------------------------------------------------
const TTL = 60_000;
const MAX_GUILDS = 300;
const listCache = new Map(); // guildId -> { docs, at }
const docCache = new Map(); // id do painel -> { doc, at }
let writes = 0; // sobe a cada gravação: uma consulta que estava no ar durante uma gravação não entra no cache

onWrite((modelName, guildId) => {
  if (modelName !== TicketPanel.modelName && modelName !== TicketConfig.modelName) return;
  writes += 1;
  if (!guildId) {
    listCache.clear();
    docCache.clear();
    return;
  }
  listCache.delete(guildId);
  // O painel só pode ser achado pelo id: descarta os painéis em cache que são deste servidor
  for (const [id, entry] of docCache) if (entry.doc.guildId === guildId) docCache.delete(id);
});

const fresh = (entry) => entry && Date.now() - entry.at < TTL;
// Cada leitura recebe a sua cópia (ObjectId continua o mesmo objeto): mexer no resultado nunca suja o cache
const copy = cloneLean;

// Converte a configuração antiga (uma só por servidor) no primeiro painel
async function migrateLegacy(guildId) {
  if (await TicketPanel.exists({ guildId })) return;
  const legacy = await TicketConfig.findOne({ guildId }).lean();
  if (!legacy) return;

  await TicketPanel.create({
    guildId,
    name: "Painel principal",
    mode: "select",
    title: legacy.panelTitle ?? null,
    description: legacy.panelDescription ?? null,
    placeholder: legacy.panelPlaceholder ?? null,
    panelImages: legacy.panelImages?.length ? legacy.panelImages : [PANEL_IMAGE],
    internalHeading: legacy.internalHeading ?? null,
    internalMessage: legacy.internalMessage ?? null,
    claimedMessage: legacy.claimedMessage ?? null,
    threadName: legacy.threadName ?? null,
    internalImages: legacy.internalImages,
    options: legacy.options?.length ? legacy.options : defaultOptions(),
    attendRoles: legacy.attendRoles,
    mentionRoles: legacy.mentionRoles,
    sent: legacy.panels ?? [],
  });
  await TicketConfig.deleteOne({ guildId });
}

function ensureMigrated(guildId) {
  if (!migrations.has(guildId)) {
    migrations.set(
      guildId,
      migrateLegacy(guildId)
        .catch((err) => console.error("[TICKET] Erro ao migrar a configuração antiga:", err))
        .finally(() => migrations.delete(guildId))
    );
  }
  return migrations.get(guildId);
}

async function listPanels(guildId) {
  const hit = listCache.get(guildId);
  if (fresh(hit)) return hit.docs.map((doc) => resolvePanel(copy(doc)));

  await ensureMigrated(guildId);
  const stamp = writes;
  const docs = await TicketPanel.find({ guildId }).sort({ createdAt: 1 }).lean();
  if (writes === stamp) {
    listCache.delete(guildId);
    listCache.set(guildId, { docs: copy(docs), at: Date.now() });
    while (listCache.size > MAX_GUILDS) listCache.delete(listCache.keys().next().value);
  }
  return docs.map(resolvePanel);
}

async function getPanel(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  const key = String(id);
  const hit = docCache.get(key);
  if (fresh(hit)) return resolvePanel(copy(hit.doc));

  const stamp = writes;
  const doc = await TicketPanel.findById(id).lean();
  if (doc && writes === stamp) {
    docCache.delete(key);
    docCache.set(key, { doc: copy(doc), at: Date.now() });
    while (docCache.size > MAX_GUILDS * 5) docCache.delete(docCache.keys().next().value);
  }
  return doc ? resolvePanel(doc) : null;
}

async function createPanel(guildId, data) {
  const doc = await TicketPanel.create({ guildId, ...data });
  return resolvePanel(doc.toObject());
}

// set: campos para salvar | unset: campos para voltar ao padrão
async function updatePanel(id, set = {}, unset = []) {
  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (unset.length) update.$unset = Object.fromEntries(unset.map((k) => [k, ""]));
  if (!Object.keys(update).length) return getPanel(id);

  const doc = await TicketPanel.findByIdAndUpdate(id, update, { returnDocument: "after" }).lean();
  return doc ? resolvePanel(doc) : null;
}

async function deletePanelDoc(id) {
  await TicketPanel.deleteOne({ _id: id });
}

// Painel que contém essa mensagem (para painéis antigos, cujo botão não tem o id do painel)
async function findPanelByMessage(guildId, messageId) {
  await ensureMigrated(guildId);
  const doc = await TicketPanel.findOne({ guildId, "sent.messageId": messageId }).lean();
  return doc ? resolvePanel(doc) : null;
}

module.exports = {
  listPanels,
  getPanel,
  createPanel,
  updatePanel,
  deletePanelDoc,
  findPanelByMessage,
};
