const ui = require("../../ui/figurinhas");
const store = require("./store");
const { withTimeout, reasonOf } = require("./stickers");

// Renomear todas as figurinhas e remover as escolhidas: uma por vez, com o progresso aparecendo no painel.
// O estado muda na hora (síncrono) e o trabalho continua em segundo plano; no fim o painel mostra o resultado.
function startJob(session, spec) {
  const job = { kind: spec.kind, total: spec.items.length, done: 0, ok: 0, failed: [], current: null };
  session.job = job;
  session.pending = null;
  session.notice = null;
  run(session, spec, job).catch((err) => {
    console.error("[FIGURINHAS] Erro no lote:", err);
    session.job = null;
    store.push(session).catch(() => {});
  });
  return job;
}

async function run(session, spec, job) {
  for (const item of spec.items) {
    if (session.closed) return; // o painel foi encerrado (substituído por outro)
    job.current = `/${item.name}`;
    store.scheduleFlush(session);
    try {
      await spec.worker(item);
      job.ok += 1;
    } catch (err) {
      if (spec.ignore?.(err)) job.ok += 1;
      else job.failed.push({ name: item.name, reason: reasonOf(err) });
    }
    job.done += 1;
  }

  await store.refreshStickers(session);
  session.job = null;
  session.view = spec.kind === "delete" ? "remove" : "overview";
  session.notice = ui.buildSummary({ title: spec.title, ok: job.ok, failed: job.failed, skipped: spec.skipped ?? 0 });
  store.touch(session);
  await store.push(session);
}

// Todas as figurinhas passam a ter o mesmo nome (as que já têm esse nome são puladas)
function startRename(session, name) {
  const items = session.stickers.filter((s) => s.name !== name);
  const reason = `Figurinhas renomeadas em massa por ${session.userTag}`;
  return startJob(session, {
    kind: "rename",
    title: "Renomeação em massa",
    items,
    skipped: session.stickers.length - items.length,
    worker: (sticker) => withTimeout(session.guild.stickers.edit(sticker.id, { name }, reason)),
  });
}

function startDelete(session, ids) {
  const items = ids.map((id) => session.stickers.find((s) => s.id === id)).filter(Boolean);
  const reason = `Figurinha removida por ${session.userTag}`;
  return startJob(session, {
    kind: "delete",
    title: "Remoção",
    items,
    worker: (sticker) => withTimeout(session.guild.stickers.delete(sticker.id, reason)),
    ignore: (err) => err?.code === 10060, // já foi apagada por outra pessoa
  });
}

module.exports = { startRename, startDelete };
