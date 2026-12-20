const GuildConfig = require("./models/GuildConfig");
const { getLean } = require("./leanCache");

// Criação em andamento por servidor: dois cliques ao mesmo tempo não tentam criar o mesmo documento
const creating = new Map();

// Devolve um documento do mongoose (config.campo = x; await config.save() continua funcionando),
// mas a leitura vem do cache em memória (database/leanCache.js) em vez de uma ida ao MongoDB a cada clique.
// Toda gravação no GuildConfig descarta o cache do servidor, então o próximo clique já lê o dado novo.
async function getGuildConfig(guildId) {
  const raw = await getLean(GuildConfig, guildId);
  if (raw) return GuildConfig.hydrate(raw);

  let pending = creating.get(guildId);
  if (!pending) {
    pending = GuildConfig.findOne({ guildId })
      .then((existing) => existing ?? GuildConfig.create({ guildId }))
      .finally(() => creating.delete(guildId));
    creating.set(guildId, pending);
  }
  return pending;
}

module.exports = { getGuildConfig };
