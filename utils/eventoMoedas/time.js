// Leitura e exibição de tempos digitados nos modais do Evento de Moedas.
// Aceita: "0" / "agora" / "imediato" (na hora), "30" (segundos), "30s", "5m", "5 min", "1h", "1h30m", "2h 10m 5s".

const UNITS = { h: 3_600_000, m: 60_000, s: 1000 };

const unitOf = (word) => {
  const w = word.toLowerCase();
  if (/^h/.test(w)) return UNITS.h;
  if (/^m/.test(w)) return UNITS.m;
  return UNITS.s; // s, seg, segundo(s)
};

/** Texto -> ms. Devolve null se não entender. */
function parseDuration(raw) {
  const text = String(raw ?? "").trim().toLowerCase().replace(/,/g, ".");
  if (!text) return null;
  if (/^(0|agora|imediato|na hora)$/.test(text)) return 0;
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text) * 1000); // número puro = segundos

  const unit = "(?:h|hr|hrs|hora|horas|m|min|mins|minuto|minutos|s|seg|segs|segundo|segundos)";
  if (!new RegExp(`^(?:\\s*\\d+(?:\\.\\d+)?\\s*${unit}\\s*)+$`).test(text)) return null;

  let total = 0;
  for (const [, n, u] of text.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${unit})`, "g"))) total += Number(n) * unitOf(u);
  return Math.round(total);
}

/** ms -> texto curto editável ("0", "10s", "5m", "1h30m"). */
function formatShort(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  if (!total) return "0";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}${s ? `${s}s` : ""}`;
}

/** ms -> texto legível para o painel ("na hora", "10 segundos", "5 minutos", "1h 30min"). */
function formatDuration(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  if (!total) return "na hora";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts = [];
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}min`);
  if (s) parts.push(`${s}s`);
  return parts.join(" ");
}

module.exports = { parseDuration, formatShort, formatDuration };
