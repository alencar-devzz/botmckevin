const { Schema, model } = require("mongoose");

// Quem pode configurar o Sistema de proteção (Anti-Raid) e o Gerenciamento de cargos, além do dono e dos administradores.
// Bloqueados valem mais que tudo (até Administrador). O dono do servidor nunca é bloqueado.
const accessConfigSchema = new Schema({
  guildId: { type: String, required: true, unique: true },
  allowRoles: { type: [String], default: [] },
  allowUsers: { type: [String], default: [] },
  denyRoles: { type: [String], default: [] },
  denyUsers: { type: [String], default: [] },
});

module.exports = model("AccessConfig", accessConfigSchema);
