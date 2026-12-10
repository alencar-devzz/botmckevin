const GuildConfig = require("../database/models/GuildConfig");
const LogConfig = require("../database/models/LogConfig");
const InviteConfig = require("../database/models/InviteConfig");
const PostConfig = require("../database/models/PostConfig");
const CallHubConfig = require("../database/models/CallHubConfig");
const ClConfig = require("../database/models/ClConfig");
const SpotifyConfig = require("../database/models/SpotifyConfig");
const EventoMoedas = require("../database/models/EventoMoedas");
const AusentesConfig = require("../database/models/AusentesConfig");
const RoleManageConfig = require("../database/models/RoleManageConfig");
const NukeConfig = require("../database/models/NukeConfig");
const BumpConfig = require("../database/models/BumpConfig");
const BioPanelConfig = require("../database/models/BioPanelConfig");
const TagPanelConfig = require("../database/models/TagPanelConfig");
const CallPresenceConfig = require("../database/models/CallPresenceConfig");
const CallState = require("../database/models/CallState");
const Sorteio = require("../database/models/Sorteio");
const { getAntiRaidConfig } = require("./antiraid/store");
const { MODULES } = require("./antiraid/defaults");

// ---------------------------------------------------------------------------
// ESTADO (ligado/desligado) DE CADA SISTEMA DO /menu
//
// Mostrado como emoji on/off ao lado do nome do sistema dentro de cada categoria.
// Cada verificação segue o mesmo liga/desliga que o painel do sistema mostra (com o mesmo padrão quando
// ainda não há configuração salva). Sistema sem liga/desliga (ex.: Criador de mensagens) fica de fora e
// aparece sem emoji. Para um sistema novo ganhar o emoji: acrescente uma função em CHECKS na categoria dele,
// com o mesmo "value" usado na lista de opções.
// Uma verificação que falhar conta como "desligado" e nunca derruba o /menu.
// ---------------------------------------------------------------------------

// Lê só os campos pedidos, sem criar documento (documento ausente = padrão do schema)
const read = (Model, guildId, fields) => Model.findOne({ guildId }).select(fields).lean();

const CHECKS = {
  geral: {
    logs: async (guildId) => (await read(LogConfig, guildId, "enabled"))?.enabled !== false,
    portaria: async (guildId) => (await read(GuildConfig, guildId, "portariaEnabled"))?.portariaEnabled !== false,
    autoroles: async (guildId) => (await read(GuildConfig, guildId, "autoRolesEnabled"))?.autoRolesEnabled !== false,
    convites: async (guildId) => (await read(InviteConfig, guildId, "enabled"))?.enabled !== false,
  },

  comunidade: {
    posts: async (guildId) => (await read(PostConfig, guildId, "enabled"))?.enabled !== false,
    calls: async (guildId) => (await read(CallHubConfig, guildId, "enabled"))?.enabled !== false,
    cl: async (guildId) => (await read(ClConfig, guildId, "enabled"))?.enabled !== false,
    spotify: async (guildId) => (await read(SpotifyConfig, guildId, "enabled"))?.enabled !== false,
    eventoMoedas: async (guildId) => (await read(EventoMoedas, guildId, "enabled"))?.enabled === true, // padrão: desligado
    ausentes: async (guildId) => (await read(AusentesConfig, guildId, "enabled"))?.enabled !== false,
  },

  moderacao: {
    tickets: async (guildId) => (await read(GuildConfig, guildId, "ticketsEnabled"))?.ticketsEnabled !== false,
    cargos: async (guildId) => (await read(RoleManageConfig, guildId, "enabled"))?.enabled !== false,
    nuke: async (guildId) => (await read(NukeConfig, guildId, "enabled"))?.enabled !== false,
    bump: async (guildId) => (await read(BumpConfig, guildId, "enabled"))?.enabled === true, // padrão: desligado
    // Sistema de proteção: ligado se algum módulo do anti-raid estiver ligado
    protecao: async (guildId) => {
      const cfg = await getAntiRaidConfig(guildId);
      return MODULES.some((m) => !m.info && m.active(cfg));
    },
  },

  self: {
    bio_panel: async (guildId) => (await read(BioPanelConfig, guildId, "enabled"))?.enabled !== false,
    tag_panel: async (guildId) => (await read(TagPanelConfig, guildId, "enabled"))?.enabled !== false,
  },

  // "msg" (Criador de mensagens) não liga/desliga, então não tem emoji
  outros: {
    // Presença em call: bot mantido numa call ou rotação de status ligada
    presencaCall: async (guildId) => {
      const [state, presence] = await Promise.all([
        read(CallState, guildId, "active"),
        read(CallPresenceConfig, guildId, "statusEnabled"),
      ]);
      return Boolean(state?.active || presence?.statusEnabled);
    },
    // Sorteios: ligado se houver algum em andamento
    sorteios: async (guildId) => Boolean(await Sorteio.exists({ guildId, status: "active" })),
  },
};

// -> { <value>: true | false } dos sistemas da categoria (group = "geral" | "comunidade" | ...)
async function getSystemStates(guildId, group) {
  const checks = CHECKS[group];
  if (!guildId || !checks) return {};
  const keys = Object.keys(checks);
  const results = await Promise.all(keys.map((key) => checks[key](guildId).catch(() => false)));
  return Object.fromEntries(keys.map((key, i) => [key, Boolean(results[i])]));
}

module.exports = { getSystemStates };
