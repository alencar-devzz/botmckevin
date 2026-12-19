const { PermissionFlagsBits } = require("discord.js");
const AccessConfig = require("../database/models/AccessConfig");

// Acesso à configuração do Sistema de proteção e do Gerenciamento de cargos (tela /menu > menu de três pontos > Acesso)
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
  if (member.guild.ownerId === member.id) return "owner";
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

module.exports = { getAccess, updateAccess, accessVerdict, canConfigure, canEditAccess };
