const { PermissionFlagsBits, MessageFlags } = require("discord.js");
const AccessConfig = require("../database/models/AccessConfig");
const { ALL_STAFF_ROLE_IDS } = require("./staffRoles");
const { isBypassUser } = require("../bypass");

// Acesso à configuração de TODOS os sistemas do /menu (tela /menu > menu de três pontos > Acesso)
const TTL = 30_000;
const cache = new Map(); // guildId -> { cfg, at }

const FIELDS = ["allowRoles", "allowUsers", "denyRoles", "denyUsers"];

const toConfig = (doc) => Object.fromEntries(FIELDS.map((key) => [key, [...(doc?.[key] ?? [])]]));

async function getAccess(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.cfg;
  const doc = await AccessConfig.findOne({ guildId }).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

async function updateAccess(guildId, patch) {
  const doc = await AccessConfig.findOneAndUpdate({ guildId }, { $set: patch }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, { cfg, at: Date.now() });
  return cfg;
}

// "owner" (sempre pode) | "deny" (bloqueado, vale mais que tudo) | "allow" (liberado) | null (sem regra: vale a permissão normal)
async function accessVerdict(member) {
  if (!member?.guild) return "deny";
  // Bypass fixo (bypass.js na raiz): sempre passa, nunca é bloqueado
  if (isBypassUser(member) || member.guild.ownerId === member.id) return "owner";
  const cfg = await getAccess(member.guild.id);
  const roles = member.roles?.cache;
  if (cfg.denyUsers.includes(member.id) || (cfg.denyRoles.length && roles?.hasAny(...cfg.denyRoles))) return "deny";
  if (cfg.allowUsers.includes(member.id) || (cfg.allowRoles.length && roles?.hasAny(...cfg.allowRoles))) return "allow";
  return null;
}

// Sistema de proteção: dono, liberados ou Administrador (menos quem está bloqueado)
async function canConfigure(member) {
  const verdict = await accessVerdict(member);
  if (verdict === "owner" || verdict === "allow") return true;
  if (verdict === "deny") return false;
  return Boolean(member.permissions?.has(PermissionFlagsBits.Administrator));
}

// Tela de acesso: só o dono ou Administrador que não esteja bloqueado (quem foi liberado não libera outras pessoas)
async function canEditAccess(member) {
  const verdict = await accessVerdict(member);
  if (verdict === "owner") return true;
  if (verdict === "deny") return false;
  return Boolean(member.permissions?.has(PermissionFlagsBits.Administrator));
}

// ======================= Sistemas do /menu =======================
// Chave = o "value" do sistema na lista da categoria (ui/geral.js, ui/comunidade.js, ui/moderacao.js, ui/self.js, ui/outros.js
// e "aparencia" no ui/mainMenu.js). Sistema novo no /menu: inclua a chave aqui (nome + regra padrão) e pronto: o botão da
// engrenagem já avisa quem não tem acesso (gateSystem) e o /menu > Acesso passa a valer para ele.
// Fora desta lista ficam "protecao" e "cargos": eles têm a própria checagem (utils/access.js: canConfigure e
// handlers/roleManageHandlers.js: guardConfig), que já respeita o Acesso e já avisa ao abrir.
//   admin = só Administrador | staff = só cargos da equipe | (sem regra) = Administrador ou cargos da equipe
const SYSTEMS = {
  aparencia: { name: "a aparência do bot" },
  logs: { name: "os logs e registros" },
  portaria: { name: "a portaria" },
  autoroles: { name: "os autoroles" },
  convites: { name: "os convites" },
  posts: { name: "os posts e o Instagram" },
  calls: { name: "o gerenciador de calls" },
  cl: { name: "o comando cl" },
  spotify: { name: "o comando spotify" },
  ausentes: { name: "o canal de ausentes" },
  tickets: { name: "os tickets" },
  nuke: { name: "o comando nnuke" },
  bump: { name: "o bump reminder" },
  bio_panel: { name: "os cargos por perfil", base: "admin" },
  tag_panel: { name: "os cargos por tag", base: "admin" },
  msg: { name: "o criador de mensagens" },
  presencaCall: { name: "a presença em call" },
  sorteios: { name: "os sorteios", base: "staff" },
};

// Pode configurar este sistema? Dono e liberados sempre; bloqueados nunca; os demais pela regra padrão do sistema.
async function canConfigureSystem(member, key) {
  const verdict = await accessVerdict(member);
  if (verdict === "owner" || verdict === "allow") return true;
  if (verdict === "deny") return false;
  const base = SYSTEMS[key]?.base;
  const isAdmin = Boolean(member.permissions?.has(PermissionFlagsBits.Administrator));
  const isStaff = Boolean(member.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS));
  if (base === "admin") return isAdmin;
  if (base === "staff") return isStaff;
  return isAdmin || isStaff;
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
// Devolve true se pode seguir. Sistema fora da lista SYSTEMS (protecao, cargos) passa direto: eles têm a própria checagem.
async function gateSystem(interaction, key) {
  if (!SYSTEMS[key]) return true;
  if (await canConfigureSystem(interaction.member, key)) return true;
  await denyConfig(interaction, key);
  return false;
}

module.exports = { getAccess, updateAccess, accessVerdict, canConfigure, canEditAccess, canConfigureSystem, gateSystem, denyConfig, SYSTEMS };
