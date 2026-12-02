const { ChannelType, PermissionsBitField } = require("discord.js");
const StructureSnapshot = require("../../database/models/StructureSnapshot");

// Espelho da estrutura do servidor (canais e cargos) + restauração automática depois de uma raid.
// Ideia: toda vez que um canal/cargo é criado ou atualizado, guardamos uma "foto" dele aqui
// (events/antiRaidStructure.js chama isso). Quando o núcleo detecta uma raid de channelDelete/
// roleDelete, ele chama restoreMany() com os ids apagados e a gente recria tudo a partir da foto.
//
// channelCreate/roleCreate/webhookCreate em raid não tem o que "restaurar" — ali a resposta certa
// é LIMPAR o lixo que o atacante criou (ver cleanupMany()).

const TTL = 60_000;
const cache = new Map(); // guildId -> { doc, at }

async function getDoc(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.doc;
  const doc = (await StructureSnapshot.findOne({ guildId }).lean()) ?? { channels: {}, roles: {} };
  cache.set(guildId, { doc, at: Date.now() });
  return doc;
}

function invalidate(guildId) {
  cache.delete(guildId);
}

// ---------- Foto de um canal/cargo ----------

function snapshotChannel(channel) {
  const overwrites = channel.permissionOverwrites?.cache
    ? [...channel.permissionOverwrites.cache.values()].map((o) => ({
        id: o.id,
        type: o.type,
        allow: o.allow.bitfield.toString(),
        deny: o.deny.bitfield.toString(),
      }))
    : [];

  return {
    name: channel.name,
    type: channel.type,
    parentId: channel.parentId ?? null,
    position: channel.rawPosition ?? channel.position ?? 0,
    topic: channel.topic ?? null,
    nsfw: channel.nsfw ?? false,
    bitrate: channel.bitrate ?? undefined,
    userLimit: channel.userLimit ?? undefined,
    rateLimitPerUser: channel.rateLimitPerUser ?? undefined,
    rtcRegion: channel.rtcRegion ?? undefined,
    permissionOverwrites: overwrites,
    savedAt: Date.now(),
  };
}

function snapshotRole(role) {
  if (role.managed || role.id === role.guild.id) return null; // cargo do sistema/integração: não guarda
  return {
    name: role.name,
    color: role.color,
    hoist: role.hoist,
    mentionable: role.mentionable,
    permissions: role.permissions.bitfield.toString(),
    position: role.rawPosition ?? role.position ?? 0,
    icon: role.icon ?? null,
    unicodeEmoji: role.unicodeEmoji ?? null,
    savedAt: Date.now(),
  };
}

async function saveChannelSnapshot(channel) {
  if (!channel?.guild) return;
  await StructureSnapshot.findOneAndUpdate(
    { guildId: channel.guild.id },
    { $set: { [`channels.${channel.id}`]: snapshotChannel(channel) } },
    { upsert: true }
  ).catch(() => {});
  invalidate(channel.guild.id);
}

async function saveRoleSnapshot(role) {
  if (!role?.guild) return;
  const snap = snapshotRole(role);
  if (!snap) return;
  await StructureSnapshot.findOneAndUpdate(
    { guildId: role.guild.id },
    { $set: { [`roles.${role.id}`]: snap } },
    { upsert: true }
  ).catch(() => {});
  invalidate(role.guild.id);
}

// Faz a primeira foto de tudo que já existe (chamado uma vez no clientReady, por servidor).
// Só grava o que ainda não está salvo, pra não sobrescrever uma foto mais recente à toa.
async function bootstrapGuild(guild) {
  const doc = await getDoc(guild.id);
  const channels = { ...doc.channels };
  const roles = { ...doc.roles };
  let changed = false;

  for (const channel of guild.channels.cache.values()) {
    if (!channels[channel.id]) {
      channels[channel.id] = snapshotChannel(channel);
      changed = true;
    }
  }
  for (const role of guild.roles.cache.values()) {
    if (!roles[role.id]) {
      const snap = snapshotRole(role);
      if (snap) {
        roles[role.id] = snap;
        changed = true;
      }
    }
  }

  if (!changed) return;
  await StructureSnapshot.findOneAndUpdate({ guildId: guild.id }, { $set: { channels, roles } }, { upsert: true }).catch(
    () => {}
  );
  invalidate(guild.id);
}

// Remove fotos não atualizadas há muito tempo, pra não acumular lixo de coisas apagadas há meses
async function pruneOld(guild, maxAgeMs = 30 * 24 * 3600_000) {
  const doc = await getDoc(guild.id);
  const cutoff = Date.now() - maxAgeMs;
  const unset = {};
  for (const [id, snap] of Object.entries(doc.channels ?? {})) if ((snap.savedAt ?? 0) < cutoff) unset[`channels.${id}`] = 1;
  for (const [id, snap] of Object.entries(doc.roles ?? {})) if ((snap.savedAt ?? 0) < cutoff) unset[`roles.${id}`] = 1;
  if (!Object.keys(unset).length) return;
  await StructureSnapshot.findOneAndUpdate({ guildId: guild.id }, { $unset: unset }).catch(() => {});
  invalidate(guild.id);
}

// ---------- Restauração (para channelDelete / roleDelete) ----------

const REASON = "Anti-Raid: restaurando após exclusão em massa";

// Recria um cargo apagado a partir da foto. Devolve { ok, name, newId } ou { ok: false, reason }.
async function restoreRole(guild, roleId) {
  const doc = await getDoc(guild.id);
  const snap = doc.roles?.[roleId];
  if (!snap) return { ok: false, name: null, reason: "sem foto salva" };

  try {
    const role = await guild.roles.create({
      name: snap.name,
      color: snap.color || undefined,
      hoist: snap.hoist,
      mentionable: snap.mentionable,
      permissions: new PermissionsBitField(BigInt(snap.permissions)),
      // ícone de cargo (imagem) exige asset em base64 que não guardamos; só o emoji nativo volta
      unicodeEmoji: snap.unicodeEmoji || undefined,
      reason: REASON,
    });
    return { ok: true, name: snap.name, newId: role.id };
  } catch (err) {
    return { ok: false, name: snap.name, reason: err?.message ?? "o Discord recusou" };
  }
}

// Recria um canal apagado. roleIdMap traduz ids de cargo antigos -> novos (quando cargos também
// foram recriados na mesma restauração), pra permissionOverwrites continuar fazendo sentido.
async function restoreChannel(guild, channelId, roleIdMap = new Map()) {
  const doc = await getDoc(guild.id);
  const snap = doc.channels?.[channelId];
  if (!snap) return { ok: false, name: null, reason: "sem foto salva" };

  const parentId = snap.parentId && guild.channels.cache.has(snap.parentId) ? snap.parentId : null;

  const permissionOverwrites = snap.permissionOverwrites
    .map((o) => ({
      id: roleIdMap.get(o.id) ?? o.id,
      type: o.type,
      allow: BigInt(o.allow),
      deny: BigInt(o.deny),
    }))
    // overwrite de cargo só entra se o cargo existir (já remapeado); de membro, sempre entra
    .filter((o) => o.type === 1 || guild.roles.cache.has(o.id));

  try {
    const channel = await guild.channels.create({
      name: snap.name,
      type: snap.type,
      parent: parentId,
      topic: snap.topic || undefined,
      nsfw: snap.nsfw,
      bitrate: snap.type === ChannelType.GuildVoice ? snap.bitrate : undefined,
      userLimit: snap.type === ChannelType.GuildVoice ? snap.userLimit : undefined,
      rateLimitPerUser: snap.rateLimitPerUser || undefined,
      rtcRegion: snap.rtcRegion || undefined,
      permissionOverwrites,
      reason: REASON,
    });
    return { ok: true, name: snap.name, newId: channel.id };
  } catch (err) {
    return { ok: false, name: snap.name, reason: err?.message ?? "o Discord recusou" };
  }
}

// Restaura vários cargos e canais apagados numa mesma leva. Cargos primeiro (pra montar o mapa de
// ids e os canais recriados já saírem com as permissões certas), depois os canais.
// Devolve um resumo pronto pra entrar no campo "Restauração" do alerta.
async function restoreMany(guild, { roleIds = [], channelIds = [] } = {}) {
  const roleIdMap = new Map();
  const doneRoles = [];
  const failedRoles = [];
  for (const id of [...new Set(roleIds)]) {
    const r = await restoreRole(guild, id);
    if (r.ok) {
      roleIdMap.set(id, r.newId);
      doneRoles.push(r.name);
    } else if (r.name) failedRoles.push(`${r.name} (${r.reason})`);
  }

  const doneChannels = [];
  const failedChannels = [];
  for (const id of [...new Set(channelIds)]) {
    const c = await restoreChannel(guild, id, roleIdMap);
    if (c.ok) doneChannels.push(c.name);
    else if (c.name) failedChannels.push(`${c.name} (${c.reason})`);
  }

  const parts = [];
  if (doneRoles.length) parts.push(`${doneRoles.length} cargo(s) recriado(s): ${doneRoles.join(", ")}`);
  if (doneChannels.length) parts.push(`${doneChannels.length} canal(is) recriado(s): ${doneChannels.join(", ")}`);
  if (failedRoles.length) parts.push(`falhou (cargo): ${failedRoles.join("; ")}`);
  if (failedChannels.length) parts.push(`falhou (canal): ${failedChannels.join("; ")}`);
  if (!parts.length) parts.push("nada pra restaurar (sem foto salva de nenhum dos dois)");
  return parts.join(" · ");
}

// ---------- Limpeza (para channelCreate / roleCreate / webhookCreate em raid) ----------

// Apaga o que o atacante criou (canais/cargos criados em massa não têm o que "restaurar" —
// são lixo, não uma perda). webhookIds limpa webhooks criados por ele (usados pra continuar
// postando mesmo depois de banido).
async function cleanupMany(guild, { channelIds = [], roleIds = [], webhookIds = [] } = {}) {
  const parts = [];

  let channelsOk = 0;
  for (const id of [...new Set(channelIds)]) {
    const channel = guild.channels.cache.get(id);
    if (channel) channelsOk += (await channel.delete("Anti-Raid: canal criado pelo invasor").then(() => 1).catch(() => 0));
  }
  if (channelsOk) parts.push(`${channelsOk} canal(is) removido(s)`);

  let rolesOk = 0;
  for (const id of [...new Set(roleIds)]) {
    const role = guild.roles.cache.get(id);
    if (role) rolesOk += (await role.delete("Anti-Raid: cargo criado pelo invasor").then(() => 1).catch(() => 0));
  }
  if (rolesOk) parts.push(`${rolesOk} cargo(s) removido(s)`);

  let webhooksOk = 0;
  if (webhookIds.length) {
    const hooks = await guild.fetchWebhooks().catch(() => null);
    for (const id of [...new Set(webhookIds)]) {
      const hook = hooks?.get(id);
      if (hook) webhooksOk += (await hook.delete("Anti-Raid: webhook criado pelo invasor").then(() => 1).catch(() => 0));
    }
  }
  if (webhooksOk) parts.push(`${webhooksOk} webhook(s) removido(s)`);

  return parts.join(" · ") || "nada pra limpar (já tinha sumido)";
}

module.exports = {
  saveChannelSnapshot,
  saveRoleSnapshot,
  bootstrapGuild,
  pruneOld,
  restoreMany,
  cleanupMany,
};
