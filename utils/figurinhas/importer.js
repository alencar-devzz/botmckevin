const ui = require("../../ui/figurinhas");
const store = require("./store");
const {
  STICKER_TYPE_STANDARD,
  FORMAT_LOTTIE,
  downloadFile,
  createSticker,
  installRateLimitGuard,
  isRateLimit,
  reasonOf,
  wait,
} = require("./stickers");

// "Importar do Discord": enquanto a importação está ativa, as figurinhas que a pessoa enviar no canal
// (de qualquer servidor) são copiadas para este servidor, sem recomprimir, todas com o mesmo nome.
const IDLE_MS = 2 * 60 * 1000; // encerra sozinha depois de 2 minutos sem envio
const MAX_RATE_RETRIES = 3;

function startImporter(session, { name, tags, description }) {
  installRateLimitGuard(session.guild.client);
  const imp = {
    name,
    tags,
    description,
    added: [],
    failed: [], // { name, reason }
    seen: new Set(), // ids já recebidos (a mesma figurinha não entra duas vezes)
    total: 0,
    done: 0,
    current: null,
    waitUntil: 0,
    wake: null,
    chain: Promise.resolve(),
    closed: false,
    idleTimer: null,
    expiresAt: 0,
  };
  session.importer = imp;
  armIdle(session);
  return imp;
}

function armIdle(session) {
  const imp = session.importer;
  if (!imp) return;
  clearTimeout(imp.idleTimer);
  imp.expiresAt = Date.now() + IDLE_MS;
  imp.idleTimer = setTimeout(async () => {
    if (imp.closed) return;
    // Ainda tem figurinha na fila: espera terminar antes de contar o tempo sem envio
    if (imp.done < imp.total) return armIdle(session);
    await finishImporter(session, "idle");
    await store.push(session);
  }, IDLE_MS);
  imp.idleTimer.unref?.();
}

// Espera o limite acabar, mas acorda na hora se a importação for encerrada
async function waitForReset(imp, ms) {
  await Promise.race([wait(ms), new Promise((resolve) => (imp.wake = resolve))]);
  imp.wake = null;
}

async function createWithRetry(session, imp, args) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await createSticker(session.guild, args);
    } catch (err) {
      if (!isRateLimit(err)) throw err;
      if (imp.closed) throw Object.assign(new Error("encerrado"), { code: "STOPPED" });
      if (attempt >= MAX_RATE_RETRIES) throw err;
      const ms = Math.max(Number(err.timeToReset ?? err.retryAfter) || 0, 1000) + 500;
      imp.waitUntil = Date.now() + ms;
      store.scheduleFlush(session);
      await waitForReset(imp, ms);
      imp.waitUntil = 0;
    }
  }
}

async function importOne(session, partial) {
  const imp = session.importer;
  if (!imp) return;
  imp.current = partial.name;
  store.scheduleFlush(session);

  try {
    // A figurinha que vem na mensagem é parcial; buscar a completa dá o tipo (padrão ou de servidor)
    let full = partial;
    try {
      full = await session.guild.client.fetchSticker(partial.id);
    } catch {
      // segue com os dados da mensagem
    }
    if (full.type === STICKER_TYPE_STANDARD) throw Object.assign(new Error("padrão"), { code: "STANDARD" });
    if ((full.format ?? partial.format) === FORMAT_LOTTIE) throw Object.assign(new Error("lottie"), { code: "LOTTIE" });

    const buffer = await downloadFile(full.url ?? partial.url);
    const sticker = await createWithRetry(session, imp, {
      buffer,
      name: imp.name,
      tags: imp.tags,
      description: imp.description,
      reason: `Figurinha importada por ${session.userTag}`,
    });
    imp.added.push(sticker?.id ?? partial.id);
  } catch (err) {
    console.error(`[FIGURINHAS] Falha ao importar "${partial.name}":`, err?.code ?? "", err?.message ?? "");
    imp.failed.push({ name: partial.name, reason: reasonOf(err) });
  }
  imp.current = null;
  imp.waitUntil = 0;
  imp.done += 1;
  store.scheduleFlush(session);
}

// Recebe as figurinhas de uma mensagem (evento events/figurinhaCollector.js)
function enqueueStickers(session, stickers) {
  const imp = session.importer;
  if (!imp || imp.closed) return;

  const fresh = stickers.filter((s) => {
    if (imp.seen.has(s.id)) return false;
    imp.seen.add(s.id);
    return true;
  });
  if (!fresh.length) return;

  imp.total += fresh.length;
  armIdle(session);
  store.touch(session);
  for (const sticker of fresh) {
    imp.chain = imp.chain.then(() => importOne(session, sticker)).catch(() => {});
  }
  store.scheduleFlush(session);
}

// Para de receber, espera a fila terminar e deixa a sessão pronta com o resultado no aviso do painel.
// Quem chamou atualiza a mensagem (ui.renderPayload) depois.
async function finishImporter(session, reason) {
  const imp = session.importer;
  if (!imp) return;
  imp.closed = true;
  clearTimeout(imp.idleTimer);
  imp.wake?.();
  await imp.chain;

  session.importer = null;
  await store.refreshStickers(session);

  const result = {
    title: reason === "idle" ? "Importação encerrada (2 min sem envio)" : "Importação concluída",
    ok: imp.added.length,
    failed: imp.failed,
  };
  session.notice = ui.buildSummary(result);
  session.pending = null;
  if (imp.added.length) {
    session.view = "list";
    session.page = ui.pageCount(session.stickers.length) - 1; // últimas páginas: onde as novas aparecem
  } else {
    session.view = "overview";
  }
  store.touch(session);
}

module.exports = { startImporter, enqueueStickers, finishImporter };
