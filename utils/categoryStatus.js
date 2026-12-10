const GuildConfig = require("../database/models/GuildConfig");
const BotConfig = require("../database/models/BotConfig");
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
// STATUS DAS CATEGORIAS DO /menu (bolinha on/off na aba Funções)
//
// Uma categoria fica ON se QUALQUER sistema dela estiver ativo (mesmo que seja só um); OFF se nenhum estiver.
// Cada sistema segue o mesmo liga/desliga que o painel dele mostra (com o mesmo padrão quando ainda não há
// configuração salva). Para um sistema novo contar: acrescente uma função em CHECKS na categoria dele.
// Uma verificação que falhar conta como "desligado" e nunca derruba o /menu.
// ---------------------------------------------------------------------------

// Lê só os campos pedidos, sem criar documento (documento ausente = padrão do schema)
const read = (Model, guildId, fields) => Model.findOne({ guildId }).select(fields).lean();

const CHECKS = {
  // Aparência não tem liga/desliga: fica ON quando alguma personalização foi feita (nome, avatar, banner, status ou prefixo)
  aparencia: [
    async (guildId) => {
      const [bot, guild] = await Promise.all([
        BotConfig.findById("global").select("name avatar banner presenceActivity").lean(),
        read(GuildConfig, guildId, "prefix"),
      ]);
      const status = bot?.presenceActivity && bot.presenceActivity !== "none";
      return Boolean(bot?.name || bot?.avatar || bot?.banner || status || guild?.prefix);
    },
  ],

  geral: [
    async (guildId) => (await read(LogConfig, guildId, "enabled"))?.enabled !== false, // Logs e registros
    async (guildId) => (await read(GuildConfig, guildId, "portariaEnabled"))?.portariaEnabled !== false, // Portaria
    async (guildId) => (await read(GuildConfig, guildId, "autoRolesEnabled"))?.autoRolesEnabled !== false, // Autoroles
    async (guildId) => (await read(InviteConfig, guildId, "enabled"))?.enabled !== false, // Convites
  ],

  comunidade: [
    async (guildId) => (await read(PostConfig, guildId, "enabled"))?.enabled !== false, // Posts e Instagram
    async (guildId) => (await read(CallHubConfig, guildId, "enabled"))?.enabled !== false, // Gerenciador de calls
    async (guildId) => (await read(ClConfig, guildId, "enabled"))?.enabled !== false, // Comando cl
    async (guildId) => (await read(SpotifyConfig, guildId, "enabled"))?.enabled !== false, // Comando spotify
    async (guildId) => (await read(EventoMoedas, guildId, "enabled"))?.enabled === true, // Evento de Moedas (padrão: desligado)
    async (guildId) => (await read(AusentesConfig, guildId, "enabled"))?.enabled !== false, // Canal de ausentes
  ],

  moderacao: [
    async (guildId) => (await read(GuildConfig, guildId, "ticketsEnabled"))?.ticketsEnabled !== false, // Tickets
    async (guildId) => (await read(RoleManageConfig, guildId, "enabled"))?.enabled !== false, // Gerenciamento de cargos
    async (guildId) => (await read(NukeConfig, guildId, "enabled"))?.enabled !== false, // Comando nnuke
    async (guildId) => (await read(BumpConfig, guildId, "enabled"))?.enabled === true, // Bump reminder (padrão: desligado)
    async (guildId) => {
      // Sistema de proteção: ON se algum módulo do anti-raid estiver ligado
      const cfg = await getAntiRaidConfig(guildId);
      return MODULES.some((m) => !m.info && m.active(cfg));
    },
  ],

  self: [
    async (guildId) => (await read(BioPanelConfig, guildId, "enabled"))?.enabled !== false, // Cargos por perfil
    async (guildId) => (await read(TagPanelConfig, guildId, "enabled"))?.enabled !== false, // Cargos por tag
  ],

  // O Criador de mensagens não liga/desliga, então não conta
  outros: [
    async (guildId) => {
      // Presença em call: bot mantido numa call ou rotação de status ligada
      const [state, presence] = await Promise.all([
        read(CallState, guildId, "active"),
        read(CallPresenceConfig, guildId, "statusEnabled"),
      ]);
      return Boolean(state?.active || presence?.statusEnabled);
    },
    async (guildId) => Boolean(await Sorteio.exists({ guildId, status: "active" })), // Sorteios em andamento
  ],
};

async function anyActive(checks, guildId) {
  const results = await Promise.all(checks.map((check) => check(guildId).catch(() => false)));
  return results.some(Boolean);
}

// -> { aparencia: bool, geral: bool, comunidade: bool, moderacao: bool, self: bool, outros: bool }
async function getCategoryStates(guildId) {
  if (!guildId) return {};
  const keys = Object.keys(CHECKS);
  const states = await Promise.all(keys.map((key) => anyActive(CHECKS[key], guildId)));
  return Object.fromEntries(keys.map((key, i) => [key, states[i]]));
}

module.exports = { getCategoryStates };
