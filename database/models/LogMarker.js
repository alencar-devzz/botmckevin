const { Schema, model } = require("mongoose");

// Marcas do sistema de logs:
//   key "heartbeat"      -> último momento em que o bot estava no ar (at)
//   key "audit:<id>"     -> entrada do registro de auditoria que já virou log (some sozinha depois de 3 dias)
const logMarkerSchema = new Schema({
  key: { type: String, required: true, unique: true },
  at: { type: Date, default: Date.now },
  expireAt: { type: Date, index: { expireAfterSeconds: 0 } },
});

module.exports = model("LogMarker", logMarkerSchema);
