const { PermissionFlagsBits, MessageFlags } = require("discord.js");
const AccessConfig = require("../database/models/AccessConfig");
const { ALL_STAFF_ROLE_IDS } = require("./staffRoles");
const { isBypassUser } = require("../bypass");

// Acesso à configuração dos sistemas do /menu (tela /menu > menu de três pontos > Acesso).
// Cada sistema tem as próprias listas de liberados e bloqueados: liberar alguém num sistema NÃO libera os outros.

// ======================= Sistemas do /menu =======================
// Chave = o "value" do sistema na lista da categoria (ui/geral.js, ui/comunidade.js, ui/moderacao.js, ui/self.js, ui/outros.js
// e "aparencia" no ui/mainMenu.js). Sistema novo no /menu: inclua a chave aqui e pronto: o botão da engrenagem já avisa quem
// não tem acesso (gateSystem) e ele aparece na tela de Acesso (as páginas são montadas sozinhas, em ordem alfabética).
//   label/description = texto da tela de Acesso (TEXTO PURO, até 100 caracteres na description)
//   name              = como aparece no aviso de "sem permissão"
//   base              = regra padrão de quem não está em nenhuma lista: "admin" (só Administrador), "staff" (só cargos da equipe);
//                       sem base = Administrador ou cargos da equipe
//   selfGate          = o sistema tem a própria checagem ao abrir (protecao e cargos), o porteiro da engrenagem não mexe nele
const SYSTEMS = {
  aparencia: { label: "Aparência e prefixo", description: "Avatar, banner, prefixo, nome e status do bot.", name: "a aparência do bot" },
  autoroles: { label: "Autoroles", description: "Cargos automáticos para quem entra no servidor.", name: "os autoroles" },
  bio_panel: { label: "Cargos por perfil", description: "Verificação de bio, status e pronomes com cargos automáticos.", name: "os cargos por perfil", base: "admin" },
  bump: { label: "Bump reminder", description: "Lembrete de bump, agradecimento, cargos, tempos e embeds.", name: "o bump reminder" },
  ausentes: { label: "Canal de ausentes", description: "Canal de voz AFK: isentos, tempo e logs.", name: "o canal de ausentes" },
  tag_panel: { label: "Cargos por tag", description: "Cargo automático para quem usa a tag do servidor no perfil.", name: "os cargos por tag", base: "admin" },
  cl: { label: "Comando cl", description: "Apaga as mensagens de quem digita cl.", name: "o comando cl" },
  nuke: { label: "Comando nnuke", description: "Recria o canal do zero.", name: "o comando nnuke" },
  spotify: { label: "Comando spotify", description: "Card da música do Spotify.", name: "o comando spotify" },
  convites: { label: "Convites", description: "Recompensas por convite e detecção de fake.", name: "os convites" },
  msg: { label: "Criador de mensagens", description: "Monte, revise e publique mensagens personalizadas.", name: "o criador de mensagens" },
  calls: { label: "Gerenciador de calls", description: "Painel da call, acesso, cargos e visual.", name: "o gerenciador de calls" },
  cargos: { label: "Gerenciamento de cargos", description: "Quem gerencia quais cargos e o painel do groles.", name: "o gerenciamento de cargos", base: "admin", selfGate: true },
  logs: { label: "Logs e registros", description: "Mensagens, banimentos, calls, canais, cargos e mais.", name: "os logs e registros" },
  portaria: { label: "Portaria", description: "Boas-vindas, saídas, DM de entrada e filtro de contas.", name: "a portaria" },
  posts: { label: "Posts e Instagram", description: "Fotos e vídeos com curtidas e comentários.", name: "os posts e o Instagram" },
  presencaCall: { label: "Presença em call", description: "Mantém o bot em uma call e alterna o status do canal.", name: "a presença em call" },
  protecao: { label: "Sistema de proteção", description: "Anti-raid, pânico, histórico de incidentes e sistemas.", name: "o sistema de proteção", base: "admin", selfGate: true },
  sorteios: { label: "Sorteios", description: "Crie, publique e acompanhe sorteios do servidor.", name: "os sorteios", base: "staff" },
  tickets: { label: "Tickets", description: "Painel, textos, imagens, cargos e opções dos tickets.", name: "os tickets" },
};

// Lista em ordem alfabética (é ela que vira as páginas da tela de Acesso)
const ACCESS_SYSTEMS = Object.entries(SYSTEMS)
  .map(([key, info]) => ({ key, ...info }))
  .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

// ======================= Listas =======================
const TTL = 30_000;
const cache = new Map(); // guildId -> { cfg, at }

const LISTS = ["allowRoles", "allowUsers", "denyRoles", "denyUsers"];
// Versão antiga: uma lista só valia para estes dois sistemas
const LEGACY_KEYS = new Set(["protecao", "cargos"]);

const toRules = (source) => Object.fromEntries(LISTS.map((field) => [field, [...(source?.[field] ?? [])]]));

// { systems: { <chave>: { allowRoles, allowUsers, denyRoles, denyUsers } } }: todos os sistemas sempre presentes
function toConfig(doc) {
  const legacy = toRules(doc);
  const systems = {};
  for (const key of Object.keys(SYSTEMS)) {
    const own = doc?.systems?.[key];
    systems[key] = own ? toRules(own) : LEGACY_KEYS.has(key) ? toRules(legacy) : toRules(null);
  }
  return { systems };
}

// Uma consulta por servidor ao mesmo tempo
const inflight = new Map(); // guildId -> Promise
const versions = new Map(); // guildId -> sobe a cada updateAccess (uma consulta antiga não pode sobrescrever o dado novo)

function load(guildId) {
  let promise = inflight.get(guildId);
  if (!promise) {
    const version = versions.get(guildId) ?? 0;
    promise = AccessConfig.findOne({ guildId })
      .lean()
      .then((doc) => {
        const cfg = toConfig(doc);
        if ((versions.get(guildId) ?? 0) === version) cache.set(guildId, { cfg, at: Date.now() });
        return cfg;
      })
      .finally(() => inflight.delete(guildId));
    inflight.set(guildId, promise);
  }
  return promise;
}

// Cache vencido: devolve o que já tem NA HORA e atualiza em segundo plano (a checagem de acesso roda em
// TODO clique de engrenagem; só a primeira leitura de cada servidor espera o banco).
// As mudanças feitas pelo próprio bot (updateAccess) entram no cache imediatamente.
async function getAccess(guildId) {
  const hit = cache.get(guildId);
  if (hit) {
    if (Date.now() - hit.at >= TTL) load(guildId).catch(() => {});
    return hit.cfg;
  }
  return load(guildId);
}

// Aquece o cache sem esperar (ex.: ao abrir o /menu)
function warmAccess(guildId) {
  if (guildId && !cache.has(guildId)) load(guildId).catch(() => {});
}

// As quatro listas de UM sistema
async function getRules(guildId, key) {
  return (await getAccess(guildId)).systems[key] ?? toRules(null);
}

// patch = { allowRoles: [...] } (qualquer um dos quatro campos). Grava as quatro listas do sistema de uma vez, assim a primeira
// edição de "protecao"/"cargos" leva junto o que vinha da lista antiga.
async function updateAccess(guildId, key, patch) {
  if (!SYSTEMS[key]) throw new Error(`Sistema desconhecido: ${key}`);
  const current = await getRules(guildId, key);
  const next = toRules({ ...current, ...patch });
  const doc = await AccessConfig.findOneAndUpdate(
    { guildId },
    { $set: { [`systems.${key}`]: next } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  const cfg = toConfig(doc);
  versions.set(guildId, (versions.get(guildId) ?? 0) + 1);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

// "owner" (sempre pode) | "deny" (bloqueado neste sistema, vale mais que tudo) | "allow" (liberado neste sistema) | null (sem regra: vale a permissão normal)
async function accessVerdict(member, key) {
  if (!member?.guild) return "deny";
  // Bypass fixo (bypass.js na raiz): sempre passa, nunca é bloqueado
  if (isBypassUser(member) || member.guild.ownerId === member.id) return "owner";
  if (!key) return null;
  const rules = await getRules(member.guild.id, key);
  const roles = member.roles?.cache;
  if (rules.denyUsers.includes(member.id) || (rules.denyRoles.length && roles?.hasAny(...rules.denyRoles))) return "deny";
  if (rules.allowUsers.includes(member.id) || (rules.allowRoles.length && roles?.hasAny(...rules.allowRoles))) return "allow";
  return null;
}

// Pode configurar este sistema? Dono e liberados sempre; bloqueados nunca; os demais pela regra padrão do sistema.
async function canConfigureSystem(member, key) {
  const verdict = await accessVerdict(member, key);
  if (verdict === "owner" || verdict === "allow") return true;
  if (verdict === "deny") return false;
  const base = SYSTEMS[key]?.base;
  const isAdmin = Boolean(member.permissions?.has(PermissionFlagsBits.Administrator));
  const isStaff = Boolean(member.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS));
  if (base === "admin") return isAdmin;
  if (base === "staff") return isStaff;
  return isAdmin || isStaff;
}

// Sistema de proteção: dono, liberados ou Administrador (menos quem está bloqueado nele)
const canConfigure = (member) => canConfigureSystem(member, "protecao");

// Tela de acesso: só o dono ou Administrador (quem foi liberado não libera outras pessoas).
// Com key: o Administrador que está bloqueado NAQUELE sistema não abre as regras dele (não dá para se desbloquear sozinho).
async function canEditAccess(member, key) {
  const verdict = await accessVerdict(member, key);
  if (verdict === "owner") return true;
  if (verdict === "deny") return false;
  return Boolean(member.permissions?.has(PermissionFlagsBits.Administrator));
}

// Aviso simples (só para quem clicou). Usa followUp se a interação já foi respondida.
function denyConfig(interaction, key) {
  const name = SYSTEMS[key]?.name ?? "este sistema";
  const payload = { content: `Você não tem permissão para configurar ${name}.`, flags: MessageFlags.Ephemeral };
  return interaction.replied || interaction.deferred
    ? interaction.followUp(payload).catch(() => {})
    : interaction.reply(payload).catch(() => {});
}

// Porteiro do botão da engrenagem: quem não tem acesso recebe o aviso AQUI e a tela do sistema nem chega a abrir.
// Devolve true se pode seguir. Sistema com selfGate (protecao, cargos) passa direto: eles têm a própria checagem ao abrir.
async function gateSystem(interaction, key) {
  const info = SYSTEMS[key];
  if (!info || info.selfGate) return true;
  if (await canConfigureSystem(interaction.member, key)) return true;
  await denyConfig(interaction, key);
  return false;
}

module.exports = {
  getAccess,
  warmAccess,
  getRules,
  updateAccess,
  accessVerdict,
  canConfigure,
  canConfigureSystem,
  canEditAccess,
  gateSystem,
  denyConfig,
  SYSTEMS,
  ACCESS_SYSTEMS,
};
