const { MessageFlags } = require("discord.js");
const PendingLog = require("../../database/models/PendingLog");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MAX_FILE_BYTES = 6_000_000; // limite para guardar anexos no Mongo
const MAX_ATTEMPTS = 8;
const RETRY_EVERY_MS = 60_000;

// ---------- Trabalhos em andamento (para esperar no desligamento) ----------

const inflight = new Set();

// Registra uma tarefa de log; o desligamento do bot espera por ela terminar
function track(promise) {
  inflight.add(promise);
  promise.finally(() => inflight.delete(promise)).catch(() => {});
  return promise;
}

// Espera os logs que já estavam sendo montados/enviados (ex.: aguardando o registro de auditoria)
async function drain(ms = 7000) {
  const end = Date.now() + ms;
  while (inflight.size && Date.now() < end) {
    await Promise.race([Promise.allSettled([...inflight]), sleep(250)]);
  }
}

// ---------- Fila de logs pendentes (sobrevive ao reinício) ----------

// Erros 4xx do Discord (sem permissão, canal apagado...) não adiantam tentar de novo; rede/5xx/429 sim
function isTransient(err) {
  const status = err?.status;
  if (typeof status === "number" && status >= 400 && status < 500 && status !== 429) return false;
  return true;
}

// Guarda a log para reenviar depois. `components` são os builders; `files` os AttachmentBuilder.
async function queue(guildId, channelId, components, files = []) {
  try {
    const stored = [];
    let size = 0;
    for (const f of files ?? []) {
      const data = f?.attachment;
      if (!Buffer.isBuffer(data)) return false; // anexo que não dá para guardar: não entra na fila
      size += data.length;
      stored.push({ name: f.name, data });
    }
    if (size > MAX_FILE_BYTES) return false;

    await PendingLog.create({
      guildId,
      channelId,
      components: components.map((c) => (typeof c.toJSON === "function" ? c.toJSON() : c)),
      files: stored,
    });
    console.log(`[LOGS] Log guardada para reenviar (canal ${channelId}).`);
    return true;
  } catch (err) {
    console.error("[LOGS] Não consegui guardar a log pendente:", err.message);
    return false;
  }
}

let busy = false;

// Reenvia o que ficou pendente. Cada registro é "reivindicado" (apagado) antes do envio,
// assim duas instâncias do bot nunca mandam a mesma log duas vezes.
async function flushPending(client) {
  if (busy || !client?.isReady?.()) return;
  busy = true;
  try {
    for (let i = 0; i < 100; i++) {
      const found = await PendingLog.findOneAndDelete({}, { sort: { createdAt: 1 } });
      if (!found) break;
      const doc = found.toObject();

      const channel =
        client.channels.cache.get(doc.channelId) ?? (await client.channels.fetch(doc.channelId).catch(() => null));
      if (!channel?.isTextBased?.()) continue; // canal não existe mais: descarta

      try {
        if (channel.isThread?.() && channel.archived) await channel.setArchived(false).catch(() => {});
        await channel.send({
          components: doc.components,
          files: doc.files?.length ? doc.files.map((f) => ({ attachment: Buffer.from(f.data), name: f.name })) : undefined,
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { parse: [] },
        });
      } catch (err) {
        if (isTransient(err) && (doc.attempts ?? 0) + 1 < MAX_ATTEMPTS) {
          await PendingLog.create({
            guildId: doc.guildId,
            channelId: doc.channelId,
            components: doc.components,
            files: doc.files,
            attempts: (doc.attempts ?? 0) + 1,
            createdAt: doc.createdAt,
          }).catch(() => {});
          break; // ainda com problema: tenta de novo no próximo ciclo
        }
        console.error(`[LOGS] Desisti de reenviar uma log pendente (${channel.id}):`, err.message);
      }
    }
  } catch (err) {
    console.error("[LOGS] Erro ao reenviar logs pendentes:", err.message);
  } finally {
    busy = false;
  }
}

// Chamado no ready: reenvia o que sobrou do reinício anterior e continua tentando de tempos em tempos
function startOutbox(client) {
  setTimeout(() => flushPending(client), 3000).unref?.();
  setInterval(() => flushPending(client), RETRY_EVERY_MS).unref?.();
}

module.exports = { track, drain, queue, isTransient, startOutbox, flushPending };
