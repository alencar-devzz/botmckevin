const { Schema, model } = require("mongoose");

// Configuração do "Canal de ausentes" (canal de voz AFK) por servidor.
// IMPORTANTE: o mongoose descarta campos que não estão declarados aqui (strict mode).
const ausentesConfigSchema = new Schema({
  guildId: { type: String, required: true, unique: true },

  enabled: { type: Boolean, default: true },

  // Canal de voz de ausentes (quem entra nele fica sem microfone e/ou sem áudio)
  channelId: { type: String, default: null },

  blockMic: { type: Boolean, default: true }, // silencia o microfone (mute de servidor)
  blockAudio: { type: Boolean, default: true }, // ensurdece (deaf de servidor): a pessoa não ouve ninguém

  // Cargos que entram no canal sem bloqueio (ex.: equipe)
  exemptRoles: { type: [String], default: [] },
  exemptAdmins: { type: Boolean, default: false }, // administradores e o dono também ficam isentos

  // Desconecta quem passar mais que X minutos no canal (0 = nunca)
  disconnectAfter: { type: Number, default: 0 },

  // Registros (o canal de logs é escolhido em /menu > Logs e registros > Logs de ausentes)
  logJoin: { type: Boolean, default: true },
  logLeave: { type: Boolean, default: true },
});

module.exports = model("AusentesConfig", ausentesConfigSchema);
