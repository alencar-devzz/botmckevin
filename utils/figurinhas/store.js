const { MessageFlags } = require("discord.js");
const ui = require("../../ui/figurinhas");
const { loadStickers } = require("./stickers");
const { getPrefix, DEFAULT_PREFIX } = require("../getPrefix");

// Sessões do painel n!fig. O painel é uma mensagem pública (comando por prefixo não tem resposta efêmera),
// então cada painel pertence a quem o abriu: só essa pessoa mexe nele. Tudo fica em memória; se o bot
// reiniciar, o painel antigo vira "encerrado" no próximo clique.
const IDLE_MS = 10 * 60 * 1000; // sem uso por 10 minutos, o painel se encerra
const FLUSH_MS = 1500; // junta várias atualizações do painel em uma só (limite de edições do Discord)

const sessions = new Map(); // id da mensagem -> sessão
const byUser = new Map(); // guildId:userId -> id da mensagem

const keyOf = (guildId, userId) => `${guildId}:${userId}`;

function createSession({ guild, userId, userTag, channelId, stickers }) {
  return {
    id: null,
    message: null,
    guild,
    userId,
    userTag,
    channelId,
    stickers, // cópia da lista do Discord (atualizada depois de cada alteração)
    view: "overview", // overview | list | remove | remove-confirm | rename-confirm | import
    page: 0,
    notice: null, // aviso do topo (resultado da última ação)
    pending: null, // { kind: "remove", ids } | { kind: "rename", name } aguardando confirmação
    importer: null, // importação em andamento (utils/figurinhas/importer.js)
    job: null, // renomeação/remoção em lote em andamento (utils/figurinhas/bulk.js)
    idleTimer: null,
    flushTimer: null,
    closed: false,
  };
}

// Liga a sessão à mensagem do painel. Um painel novo da mesma pessoa encerra o anterior.
function register(session, message) {
  const key = keyOf(session.guild.id, session.userId);
  const previous = sessions.get(byUser.get(key));
  if (previous) closeSession(previous, "replaced").catch(() => {});

  session.id = message.id;
  session.message = message;
  sessions.set(session.id, session);
  byUser.set(key, session.id);
  touch(session);
}

const get = (id) => sessions.get(id) ?? null;

// Procura a importação ativa de uma pessoa num canal (usado pelo evento que recebe as figurinhas)
function findImporting(guildId, channelId, userId) {
  for (const session of sessions.values()) {
    if (session.closed || !session.importer || session.importer.closed) continue;
    if (session.guild.id === guildId && session.channelId === channelId && session.userId === userId) return session;
  }
  return null;
}

// Renova o prazo de inatividade
function touch(session) {
  if (session.closed) return;
  clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => {
    // Importação ou lote em andamento nunca é interrompido por inatividade
    if (session.importer || session.job) return touch(session);
    closeSession(session, "idle").catch(() => {});
  }, IDLE_MS);
  session.idleTimer.unref?.();
}

// Atualiza a lista de figurinhas da sessão a partir do Discord
async function refreshStickers(session) {
  try {
    session.stickers = await loadStickers(session.guild);
  } catch (err) {
    console.error("[FIGURINHAS] Não consegui atualizar a lista:", err?.message ?? err);
  }
  session.page = ui.clampPage(session.page, session.stickers.length);
}

// Edita a mensagem do painel pelo canal (sem depender de interação)
async function push(session) {
  if (session.closed || !session.message) return;
  clearTimeout(session.flushTimer);
  session.flushTimer = null;
  await session.message
    .edit(ui.renderPayload(session))
    .catch((err) => console.error("[FIGURINHAS] Não consegui atualizar o painel:", err?.message ?? err));
}

function scheduleFlush(session, ms = FLUSH_MS) {
  if (session.closed || session.flushTimer) return;
  session.flushTimer = setTimeout(() => {
    session.flushTimer = null;
    push(session).catch(() => {});
  }, ms);
}

async function closeSession(session, reason) {
  if (session.closed) return;
  session.closed = true;
  clearTimeout(session.idleTimer);
  clearTimeout(session.flushTimer);
  if (session.importer) {
    session.importer.closed = true;
    clearTimeout(session.importer.idleTimer);
    session.importer.wake?.();
  }

  sessions.delete(session.id);
  const key = keyOf(session.guild.id, session.userId);
  if (byUser.get(key) === session.id) byUser.delete(key);

  let prefix = DEFAULT_PREFIX;
  try {
    prefix = await getPrefix(session.guild.id);
  } catch {
    // usa o prefixo padrão
  }
  await session.message
    ?.edit({ components: ui.buildClosed(reason, prefix), flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } })
    .catch(() => {});
}

module.exports = { createSession, register, get, findImporting, touch, refreshStickers, push, scheduleFlush, closeSession };
