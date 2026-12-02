// Logs de diagnóstico do anti-spam / anti-link. Ligue com ANTIRAID_DEBUG=1 no .env
// para ver no console POR QUE uma mensagem não foi punida.
const ON = ["1", "true", "on"].includes(String(process.env.ANTIRAID_DEBUG ?? "").toLowerCase());

function debug(system, text) {
  if (ON) console.log(`[ANTIRAID:${system}] ${text}`);
}

module.exports = { debug };
