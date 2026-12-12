const { Schema, model } = require("mongoose");

// Logs que o bot não conseguiu enviar (reinício, queda de rede, erro do Discord).
// Depois do reinício o bot reenvia cada uma (utils/logs/outbox.js). Some sozinha depois de 24h.
const pendingLogSchema = new Schema({
  guildId: { type: String, required: true },
  channelId: { type: String, required: true },
  components: { type: Schema.Types.Mixed, required: true }, // componentes já em JSON
  files: [{ _id: false, name: String, data: Buffer }], // anexos (.txt, imagens) guardados no próprio registro
  attempts: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 24 * 60 * 60 } },
});

module.exports = model("PendingLog", pendingLogSchema);
