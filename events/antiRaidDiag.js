const { PermissionFlagsBits } = require("discord.js");
const { getAntiRaidConfig } = require("../utils/antiraid/store");
const { BUILD } = require("../utils/antiraid/debug");

// Diagnóstico ao ligar: mostra no console se o anti-spam/anti-link estão ligados e se faltam permissões ao bot.
module.exports = {
  name: "clientReady",
  once: true,
  async execute(client) {
    console.log(`[ANTIRAID] Correções de anti-spam/anti-link carregadas (${BUILD})`);
    for (const guild of client.guilds.cache.values()) {
      try {
        const cfg = await getAntiRaidConfig(guild.id);
        const me = guild.members.me;
        const missing = [
          ["ManageMessages", PermissionFlagsBits.ManageMessages],
          ["ModerateMembers", PermissionFlagsBits.ModerateMembers],
          ["KickMembers", PermissionFlagsBits.KickMembers],
        ]
          .filter(([, flag]) => !me?.permissions.has(flag))
          .map(([name]) => name);
        console.log(
          `[ANTIRAID] ${guild.name}: anti-spam ${cfg.spam.enabled ? "LIGADO" : "DESLIGADO"}, ` +
            `anti-link ${cfg.antiLink.enabled ? "LIGADO" : "DESLIGADO"}` +
            (missing.length ? ` | FALTAM PERMISSÕES: ${missing.join(", ")}` : "")
        );
      } catch (err) {
        console.error(`[ANTIRAID] Não consegui ler a configuração de ${guild.name}:`, err?.message ?? err);
      }
    }
  },
};
