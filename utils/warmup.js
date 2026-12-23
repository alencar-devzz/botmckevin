// Carrega as configurações na memória assim que o bot liga: o primeiro comando depois de um reinício não espera o banco.
const { getPrefix } = require("./getPrefix");
const { getAfk } = require("./afk/store");
const { getClConfig } = require("./cl/store");
const { getNukeConfig } = require("./nuke/store");
const { getCallHubConfig } = require("./callHubStore");
const { getRoleManageConfig } = require("./roleManage");
const { getInviteConfig } = require("./invites/configStore");
const { getAntiRaidConfig } = require("./antiraid/store");
const { warmAccess } = require("./access");
const { warmSystemStates } = require("./categoryStatus");

function warmup(client) {
  const loaders = [getPrefix, getClConfig, getNukeConfig, getCallHubConfig, getRoleManageConfig, getInviteConfig, getAntiRaidConfig];
  for (const guildId of client.guilds.cache.keys()) {
    // em paralelo e sem esperar: nada aqui atrasa o resto do início
    for (const load of loaders) Promise.resolve().then(() => load(guildId)).catch(() => {});
    Promise.resolve().then(() => getAfk(guildId, client.user.id)).catch(() => {});
    warmAccess(guildId);
    warmSystemStates(guildId);
  }
}

module.exports = { warmup };
