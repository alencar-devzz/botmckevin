// Apagar rápido: junta as mensagens do mesmo canal numa janela curta e apaga de uma vez (bulkDelete = 1 requisição
// para até 100 mensagens). Apagar uma por uma durante um raid estoura o limite de requisições do Discord e fica lento.
const { debug } = require("./debug");

const WINDOW_MS = 120;
const queues = new Map(); // channelId -> { items: [{ message, resolve, reject }], timer }

function single(item) {
  return item.message.delete().then(
    () => item.resolve(true),
    (err) => item.reject(err)
  );
}

async function flushChunk(channel, items) {
  if (items.length === 1 || typeof channel.bulkDelete !== "function") {
    await Promise.all(items.map(single));
    return;
  }
  try {
    await channel.bulkDelete(items.map((i) => i.message.id), true);
    for (const i of items) i.resolve(true);
  } catch {
    await Promise.all(items.map(single)); // plano B: uma por uma (devolve o erro real de cada uma)
  }
}

async function flush(channel) {
  const queue = queues.get(channel.id);
  queues.delete(channel.id);
  if (!queue) return;
  for (let i = 0; i < queue.items.length; i += 100) await flushChunk(channel, queue.items.slice(i, i + 100));
}

// Resolve quando a mensagem foi apagada; rejeita com o erro do Discord se não deu (ex.: 10008, sem permissão)
function deleteFast(message) {
  return new Promise((resolve, reject) => {
    const channel = message.channel;
    const done = resolve;
    resolve = (v) => {
      debug("apagar", `mensagem apagada ${Date.now() - message.createdTimestamp}ms depois de enviada`);
      done(v);
    };
    let queue = queues.get(channel.id);
    if (!queue) {
      queue = { items: [], timer: null };
      queues.set(channel.id, queue);
    }
    queue.items.push({ message, resolve, reject });
    if (!queue.timer) queue.timer = setTimeout(() => flush(channel).catch(() => {}), WINDOW_MS);
  });
}

module.exports = { deleteFast };
