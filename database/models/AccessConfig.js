const { Schema, model } = require("mongoose");

// Quem pode configurar cada sistema do /menu (tela /menu > menu de três pontos > Acesso), além do dono e dos administradores.
// Os campos deny* ficaram da versão com bloqueio e não são mais usados.
//   systems: { <chave do sistema>: { allowRoles, allowUsers, denyRoles, denyUsers } }  (chaves em utils/access.js: SYSTEMS)
// Os quatro campos soltos abaixo são da versão antiga (uma lista só para o servidor inteiro). Eles seguem valendo apenas para
// "protecao" e "cargos" enquanto esses dois não forem editados na tela nova (utils/access.js: toConfig).
const accessConfigSchema = new Schema({
  guildId: { type: String, required: true, unique: true },
  allowRoles: { type: [String], default: [] },
  allowUsers: { type: [String], default: [] },
  denyRoles: { type: [String], default: [] },
  denyUsers: { type: [String], default: [] },
  // sem default de propósito: um default em "systems" conflitaria com o $set de "systems.<chave>" no upsert
  systems: { type: Schema.Types.Mixed },
});

module.exports = model("AccessConfig", accessConfigSchema);
