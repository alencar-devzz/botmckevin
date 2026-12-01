const { Schema, model } = require("mongoose");

// Quem está (ou ficou) bloqueado pelo sistema de ausentes.
// Guarda o estado de microfone/áudio que a pessoa tinha ANTES, para devolver exatamente igual ao sair
// (ex.: quem já estava silenciado por um moderador continua silenciado).
// pending = a pessoa saiu da call com o bloqueio ainda ligado (o Discord só deixa mudar quem está em call);
// o bloqueio é tirado na próxima vez que ela entrar em qualquer outra call.
const ausentesStateSchema = new Schema({
  guildId: { type: String, required: true },
  userId: { type: String, required: true },
  channelId: { type: String, default: null },

  prevMute: { type: Boolean, default: false },
  prevDeaf: { type: Boolean, default: false },
  setMute: { type: Boolean, default: false }, // o bot mexeu no microfone
  setDeaf: { type: Boolean, default: false }, // o bot mexeu no áudio

  joinedAt: { type: Date, default: Date.now },
  pending: { type: Boolean, default: false },
});

ausentesStateSchema.index({ guildId: 1, userId: 1 }, { unique: true });

module.exports = model("AusentesState", ausentesStateSchema);
