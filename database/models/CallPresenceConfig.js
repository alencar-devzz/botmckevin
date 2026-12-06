const { Schema, model } = require("mongoose");

// Configuração da "Presença em call" (/menu > Moderação) por servidor.
// IMPORTANTE: o mongoose descarta campos que não estão declarados aqui (strict mode).
//
// O bot ficar conectado na call NÃO é salvo aqui: isso é do sistema de call (CallState / utils/callKeeper.js).
// Aqui ficam o canal principal e a rotação de status do canal de voz. Os dois recursos funcionam separadamente.
const callPresenceConfigSchema = new Schema({
  guildId: { type: String, required: true, unique: true },

  // Call principal: onde o bot fica conectado e onde o status é aplicado
  channelId: { type: String, default: null },

  // Rotação do status do canal de voz
  statusEnabled: { type: Boolean, default: false },
  statuses: { type: [String], default: [] }, // vazio = usa os textos padrão (utils/callPresence/store.js)
  intervalSec: { type: Number, default: 60 },
});

module.exports = model("CallPresenceConfig", callPresenceConfigSchema);
