// Logs de diagnóstico do anti-spam / anti-link. Ligue com ANTIRAID_DEBUG=1 no .env
// para ver no console POR QUE uma mensagem não foi punida.
const ON = ["1", "true", "on"].includes(String(process.env.ANTIRAID_DEBUG ?? "").toLowerCase());

function debug(system, text) {
  if (ON) console.log(`[ANTIRAID:${system}] ${text}`);
}

// Marca da versão das correções de anti-spam/anti-link (aparece no console e em n!archeck: confirma que o deploy novo está no ar)
const BUILD = "antiraid-fix-v2";

module.exports = { debug, BUILD };
