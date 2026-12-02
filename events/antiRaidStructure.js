const { saveChannelSnapshot, saveRoleSnapshot, bootstrapGuild, pruneOld } = require("../utils/antiraid/structure");

// Mantém o espelho de canais/cargos (utils/antiraid/structure.js) sempre atualizado, pra quando
// uma raid apagar algo o núcleo ter de onde restaurar. Guarda a foto em toda criação/edição —
// nunca na exclusão: o que importa é ter a ÚLTIMA versão boa de cada id antes dele sumir.

module.exports = [
  { name: "channelCreate", async execute(channel) { await saveChannelSnapshot(channel); } },
  {
    name: "channelUpdate",
    async execute(_old, channel) {
      await saveChannelSnapshot(channel);
    },
  },
  { name: "roleCreate", async execute(role) { await saveRoleSnapshot(role); } },
  {
    name: "roleUpdate",
    async execute(_old, role) {
      await saveRoleSnapshot(role);
    },
  },
  {
    name: "clientReady",
    once: true,
    async execute(client) {
      // dá tempo do cache de canais/cargos/membros carregar antes de fotografar tudo
      setTimeout(() => {
        (async () => {
          for (const guild of client.guilds.cache.values()) {
            await bootstrapGuild(guild).catch((err) => console.error("[ANTIRAID] Erro no snapshot inicial:", err.message));
            await pruneOld(guild).catch(() => {});
          }
        })();
      }, 15_000).unref?.();
    },
  },
];
