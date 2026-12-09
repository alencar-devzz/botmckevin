const { ChannelType, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../staffRoles");
const { LOG_CATEGORIES, LOG_KEYS } = require("./categories");

// Permissões dos canais de logs: ninguém vê, o bot envia e a staff só lê
function overwrites(guild) {
  const me = guild.members.me;
  return [
    { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: me.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.CreatePublicThreads,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
    ...ALL_STAFF_ROLE_IDS.filter((id) => guild.roles.cache.has(id)).map((id) => ({
      id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: [PermissionFlagsBits.SendMessages],
    })),
  ];
}

async function createThread(forum, key, reason) {
  const label = LOG_CATEGORIES[key].label;
  return forum.threads.create({
    name: label.slice(0, 100),
    message: { content: `Registros de ${label.toLowerCase()}.` },
    reason,
  });
}

async function createForum(guild, parentId, reason) {
  return guild.channels.create({
    name: "logs",
    type: ChannelType.GuildForum,
    parent: parentId ?? undefined,
    topic: "Cada tipo de log tem o seu próprio tópico.",
    permissionOverwrites: overwrites(guild),
    reason,
  });
}

// Cria a categoria "Logs" com tudo dentro. Preenche `result` ({ chave: id }) conforme vai criando,
// assim, se algo falhar no meio, o que já foi criado ainda pode ser salvo.
async function createAll(guild, structure, user, result = {}) {
  const reason = `Sistema de logs configurado por ${user.tag}`;
  const parent = await guild.channels.create({
    name: "Logs",
    type: ChannelType.GuildCategory,
    permissionOverwrites: overwrites(guild),
    reason,
  });

  if (structure === "forum") {
    const forum = await createForum(guild, parent.id, reason);
    for (const key of LOG_KEYS) result[key] = (await createThread(forum, key, reason)).id;
  } else {
    for (const key of LOG_KEYS) {
      const channel = await guild.channels.create({
        name: `logs-${LOG_CATEGORIES[key].slug}`,
        type: ChannelType.GuildText,
        parent: parent.id,
        permissionOverwrites: overwrites(guild),
        reason,
      });
      result[key] = channel.id;
    }
  }
  return result;
}

// Cria só o destino de uma categoria (botão "Criar canal automaticamente")
async function createOne(guild, key, structure, user, parentId) {
  const reason = `Canal de logs (${LOG_CATEGORIES[key].label}) criado por ${user.tag}`;

  if (structure === "forum") {
    const isLogsForum = (c) => c.type === ChannelType.GuildForum && c.name === "logs";
    const forum =
      guild.channels.cache.find((c) => isLogsForum(c) && parentId && c.parentId === parentId) ??
      guild.channels.cache.find(isLogsForum) ??
      (await createForum(guild, parentId, reason));
    return createThread(forum, key, reason);
  }

  return guild.channels.create({
    name: `logs-${LOG_CATEGORIES[key].slug}`,
    type: ChannelType.GuildText,
    parent: parentId ?? undefined,
    permissionOverwrites: overwrites(guild),
    reason,
  });
}

module.exports = { createAll, createOne };
