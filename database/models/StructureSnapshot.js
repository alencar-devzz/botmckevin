const { Schema, model } = require("mongoose");

// Espelho leve da estrutura do servidor (canais e cargos), mantido atualizado em tempo real
// por events/antiRaidStructure.js. É o que o núcleo do Anti-Raid usa pra RECRIAR canais/cargos
// apagados numa raid (utils/antiraid/structure.js). Cada entrada vale pelo próprio "id" do
// Discord: quando o canal/cargo é apagado de verdade, a entrada continua aqui até ser podada
// (ver pruneOld em structure.js) — é o que permite restaurar mesmo que a config do Anti-Raid
// nunca tenha sido aberta antes do ataque (o snapshot inicial é feito no clientReady).
const structureSnapshotSchema = new Schema({
  guildId: { type: String, required: true, unique: true },
  channels: { type: Schema.Types.Mixed, default: {} }, // channelId -> snapshot do canal
  roles: { type: Schema.Types.Mixed, default: {} }, // roleId -> snapshot do cargo
});

module.exports = model("StructureSnapshot", structureSnapshotSchema);
