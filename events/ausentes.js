const AusentesConfig = require("../database/models/AusentesConfig");
const { updateAusentesConfig } = require("../utils/ausentes/store");
const { handleVoiceUpdate, syncGuild, forgetMember } = require("../utils/ausentes/engine");

// Canal de ausentes (canal de voz AFK): bloqueia microfone e áudio de quem entra.
// Configurado em n!menu → Comunidade e interação → Canal de ausentes.
module.exports = [
  {
    name: "voiceStateUpdate",
    async execute(oldState, newState) {
      try {
        await handleVoiceUpdate(oldState, newState);
      } catch (err) {
        console.error("[AUSENTES] Erro no evento de voz:", err);
      }
    },
  },

  // Ao ligar o bot: bloqueia quem já estava no canal e libera quem ficou com bloqueio sobrando
  {
    name: "clientReady",
    once: true,
    async execute(client) {
      for (const guild of client.guilds.cache.values()) {
        try {
          await syncGuild(guild);
        } catch (err) {
          console.error("[AUSENTES] Erro ao sincronizar ao iniciar:", err.message);
        }
      }
    },
  },

  // Canal de ausentes apagado: tira da configuração
  {
    name: "channelDelete",
    async execute(channel) {
      try {
        if (!channel.guild) return;
        const saved = await AusentesConfig.findOne({ guildId: channel.guild.id, channelId: channel.id }).lean();
        if (!saved) return;
        await updateAusentesConfig(channel.guild.id, { channelId: null });
        await syncGuild(channel.guild);
      } catch (err) {
        console.error("[AUSENTES] Erro ao tratar canal apagado:", err.message);
      }
    },
  },

  // Quem sai do servidor não precisa mais de registro (o Discord já limpa o mute/deaf)
  {
    name: "guildMemberRemove",
    async execute(member) {
      try {
        await forgetMember(member.guild.id, member.id);
      } catch (err) {
        console.error("[AUSENTES] Erro ao limpar membro que saiu:", err.message);
      }
    },
  },
];
