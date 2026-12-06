const { Schema, model } = require("mongoose");

// Estado do sistema de call do bot (um documento por servidor).
//
// active = true  -> o bot DEVE estar na call (reconecta sozinho se cair ou se o bot reiniciar)
// active = false -> o bot foi desconectado de propósito (painel ou um membro) e NÃO volta sozinho
//
// stopReason explica por que está inativo: "button" | "member" | "channel_deleted" | null
// (documentos antigos com a lista "panels" continuam funcionando: o campo só é ignorado)
const callStateSchema = new Schema(
  {
    guildId: { type: String, required: true, unique: true },
    channelId: { type: String, default: null },
    active: { type: Boolean, default: false },
    stopReason: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = model("CallState", callStateSchema);
