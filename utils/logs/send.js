const { MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { getCategory, isLogsEnabled } = require("./store");
const { buildLogComponents } = require("./render");

// Retorna a configuração da categoria se ela puder enviar logs agora; senão null
async function activeCategory(guild, key, isBot = false) {
  if (!guild) return null;
  if (!(await isLogsEnabled(guild.id))) return null; // logs desativados no /menu
  const cfg = await getCategory(guild.id, key);
  if (!cfg.enabled || !cfg.channelId) return null;
  if (isBot && cfg.ignoreBots) return null;
  return cfg;
}

async function deliver(guild, cfg, spec) {
  const channel =
    guild.channels.cache.get(cfg.channelId) ??
    (await guild.channels.fetch(cfg.channelId).catch(() => null));
  if (!channel?.isTextBased?.()) return false;

  try {
    // Card de mensagem: vai só a imagem (sem container/embed) e um botão de link cinza
    if (spec.cardOnly && spec.files?.length) {
      await channel.send({
        files: spec.files,
        components: spec.link
          ? [
              new ActionRowBuilder().addComponents(
                new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(spec.link.label).setURL(spec.link.url)
              ),
            ]
          : undefined,
        allowedMentions: { parse: [] },
      });
      return true;
    }

    await channel.send({
      components: buildLogComponents({ ...spec, guild }),
      files: spec.files?.length ? spec.files : undefined, // imagem do card e arquivos .txt
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] }, // as menções aparecem, mas ninguém é notificado
    });
    return true;
  } catch (err) {
    console.error(`[LOGS] Não consegui enviar no canal ${cfg.channelId}:`, err.message);
    return false;
  }
}

module.exports = { activeCategory, deliver };
