const { MessageFlags } = require("discord.js");
const { getCategory, isLogsEnabled } = require("./store");
const { buildLogComponents } = require("./render");
const { track, queue, isTransient } = require("./outbox");

// Retorna a configuração da categoria se ela puder enviar logs agora; senão null
async function activeCategory(guild, key, isBot = false) {
  if (!guild) return null;
  if (!(await isLogsEnabled(guild.id))) return null; // logs desativados no /menu
  const cfg = await getCategory(guild.id, key);
  if (!cfg.enabled || !cfg.channelId) return null;
  if (isBot && cfg.ignoreBots) return null;
  return cfg;
}

// Envia a log. Se o envio falhar por algo passageiro (reinício, rede, erro do Discord), a log fica guardada
// no banco e é reenviada depois (utils/logs/outbox.js).
function deliver(guild, cfg, spec) {
  return track(deliverNow(guild, cfg, spec));
}

async function deliverNow(guild, cfg, spec) {
  // Aceita canal de texto, de anúncios e também tópico (post) de fórum
  const channel =
    guild.channels.cache.get(cfg.channelId) ??
    (await guild.channels.fetch(cfg.channelId).catch(() => null)) ??
    (await guild.client.channels.fetch(cfg.channelId).catch(() => null));
  if (!channel?.isTextBased?.()) return false;
  if (channel.isThread?.() && channel.archived) await channel.setArchived(false).catch(() => {});

  const components = buildLogComponents({ ...spec, guild });
  try {
    await channel.send({
      components,
      files: spec.files?.length ? spec.files : undefined, // imagem do card e arquivos .txt
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] }, // as menções aparecem, mas ninguém é notificado
    });
    return true;
  } catch (err) {
    console.error(`[LOGS] Não consegui enviar no canal ${cfg.channelId}:`, err.message);
    if (isTransient(err)) await queue(guild.id, channel.id, components, spec.files);
    return false;
  }
}

module.exports = { activeCategory, deliver };
