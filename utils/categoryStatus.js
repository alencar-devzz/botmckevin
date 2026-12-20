const GuildConfig = require("../database/models/GuildConfig");
const LogConfig = require("../database/models/LogConfig");
const InviteConfig = require("../database/models/InviteConfig");
const PostConfig = require("../database/models/PostConfig");
const CallHubConfig = require("../database/models/CallHubConfig");
const ClConfig = require("../database/models/ClConfig");
const SpotifyConfig = require("../database/models/SpotifyConfig");
const AusentesConfig = require("../database/models/AusentesConfig");
const RoleManageConfig = require("../database/models/RoleManageConfig");
const NukeConfig = require("../database/models/NukeConfig");
const BumpConfig = require("../database/models/BumpConfig");
const BioPanelConfig = require("../database/models/BioPanelConfig");
const TagPanelConfig = require("../database/models/TagPanelConfig");
const CallPresenceConfig = require("../database/models/CallPresenceConfig");
const CallState = require("../database/models/CallState");
const Sorteio = require("../database/models/Sorteio");
const AntiRaidConfig = require("../database/models/AntiRaidConfig");
const { getAntiRaidConfig } = require("./antiraid/store");
const { MODULES } = require("./antiraid/defaults");
const { onWrite } = require("../database/writeWatch");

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

// ---------------------------------------------------------------------------
// CACHE DOS ESTADOS
// Cada clique que redesenha uma categoria (abrir, página anterior/próxima, Voltar) chamava até 6 consultas ao
// MongoDB só para pintar os emojis on/off. Agora o resultado fica na memória:
//   · qualquer gravação num dos models abaixo (liga/desliga feito pelo bot) descarta na hora o servidor
//     (database/writeWatch.js), então o emoji nunca fica velho depois de uma mudança;
//   · o cache só vence por segurança (TTL): vencido, devolve o que tem e atualiza em segundo plano;
//   · várias leituras ao mesmo tempo viram uma só.
// ---------------------------------------------------------------------------
const TTL = 30_000;
const MAX_ENTRIES = 1000;
const WATCHED = new Set(
  [GuildConfig, LogConfig, InviteConfig, PostConfig, CallHubConfig, ClConfig, SpotifyConfig, AusentesConfig, RoleManageConfig, NukeConfig, BumpConfig, BioPanelConfig, TagPanelConfig, CallPresenceConfig, CallState, Sorteio, AntiRaidConfig].map(
    (Model) => Model.modelName
  )
);

const cache = new Map(); // `${guildId}:${group}` -> { states, at }
const inflight = new Map(); // `${guildId}:${group}` -> Promise
const versions = new Map(); // guildId -> número (sobe a cada gravação)
let epoch = 0;

onWrite((modelName, guildId) => {
  if (!WATCHED.has(modelName)) return;
  if (!guildId) {
    cache.clear();
    epoch += 1;
    return;
  }
  versions.set(guildId, (versions.get(guildId) ?? 0) + 1);
  for (const group of Object.keys(CHECKS)) cache.delete(`${guildId}:${group}`);
});

async function compute(guildId, group) {
  const checks = CHECKS[group];
  const keys = Object.keys(checks);
  const results = await Promise.all(keys.map((key) => checks[key](guildId).catch(() => false)));
  return Object.fromEntries(keys.map((key, i) => [key, Boolean(results[i])]));
}

function load(guildId, group) {
  const id = `${guildId}:${group}`;
  let promise = inflight.get(id);
  if (promise) return promise;

  // Gravação durante a consulta: o resultado pode ser velho e não entra no cache
  const version = versions.get(guildId) ?? 0;
  const era = epoch;

  promise = compute(guildId, group)
    .then((states) => {
      if (epoch === era && (versions.get(guildId) ?? 0) === version) {
        cache.delete(id);
        cache.set(id, { states, at: Date.now() });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
      }
      return states;
    })
    .finally(() => inflight.delete(id));
  inflight.set(id, promise);
  return promise;
}

// -> { <value>: true | false } dos sistemas da categoria (group = "geral" | "comunidade" | ...)
async function getSystemStates(guildId, group) {
  if (!guildId || !CHECKS[group]) return {};
  const hit = cache.get(`${guildId}:${group}`);
  if (hit) {
    if (Date.now() - hit.at >= TTL) load(guildId, group).catch(() => {});
    return { ...hit.states };
  }
  return { ...(await load(guildId, group)) };
}

// Aquece todas as categorias do servidor sem esperar (chamado quando o /menu abre)
function warmSystemStates(guildId) {
  if (!guildId) return;
  for (const group of Object.keys(CHECKS)) {
    if (!cache.has(`${guildId}:${group}`)) load(guildId, group).catch(() => {});
  }
}

module.exports = { getSystemStates, warmSystemStates };
