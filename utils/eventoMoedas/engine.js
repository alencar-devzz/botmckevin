const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
} = require("discord.js");
const { getConfig, updateConfig, clearActive, addParticipant } = require("./store");
const { parseEmoji } = require("../msgBuilder/render");
const { chunkText } = require("../msgBuilder/render");
const { colorValue, isStored } = require("../msgBuilder/store");
const { DEFAULT_EMBED_TEXT, DEFAULT_WIN_TEXT } = require("./defaults");
const MessageAsset = require("../../database/models/MessageAsset");

// ---- timers ----
// Um timer por guildId: agenda o próximo evento.
const timers   = new Map(); // guildId → NodeJS.Timeout (interval timer)
const windows  = new Map(); // guildId → NodeJS.Timeout (window close timer)

// ---- helpers ----

const V2 = MessageFlags.IsComponentsV2;

const text = (content) =>
  new TextDisplayBuilder().setContent(String(content).slice(0, 3800));

const divider = (large = false) =>
  new SeparatorBuilder().setSpacing(
    large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small
  );

function formatMs(ms) {
  if (ms < 60_000) return `${Math.round(ms / 1000)} segundos`;
  const m = Math.round(ms / 60_000);
  return m === 1 ? "1 minuto" : `${m} minutos`;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Resolve variáveis do texto da embed. */
function resolveEmbedText(raw, { command, windowMs, guildName }) {
  return String(raw || DEFAULT_EMBED_TEXT)
    .replace(/{comando}/g, command)
    .replace(/{janela}/g,  formatMs(windowMs))
    .replace(/{servidor}/g, guildName);
}

/** Resolve variáveis do texto de ganhador. */
function resolveWinText(raw, { mention, coins, guildName }) {
  return String(raw || DEFAULT_WIN_TEXT)
    .replace(/{ganhador}/g, mention)
    .replace(/{moedas}/g,   String(coins))
    .replace(/{servidor}/g, guildName);
}

/** Monta a mensagem Components V2 do evento a partir do bloco configurado. */
async function buildEventMessage(config, guild) {
  const prefix = guild.client._prefix ?? "n!"; // pega o prefixo em tempo real se disponível
  const rawText = resolveEmbedText(config.block?.text || DEFAULT_EMBED_TEXT, {
    command:  `${prefix}${config.command}`,
    windowMs: config.windowMs,
    guildName: guild.name,
  });

  const container = new ContainerBuilder();

  // Cor da barra lateral
  const colorVal = colorValue(config.block?.color);
  if (colorVal) container.setAccentColor(colorVal);

  // Texto com marcadores de separador
  const chunks = chunkText(rawText, { image: Boolean(config.block?.image) });

  let imagePlaced = false;
  for (const chunk of chunks) {
    if (chunk.type === "text") {
      container.addTextDisplayComponents(text(chunk.value));
    } else if (chunk.type === "sep") {
      container.addSeparatorComponents(divider(chunk.large));
    } else if (chunk.type === "image" && config.block?.image && !imagePlaced) {
      imagePlaced = true;
      let url = config.block.image;
      if (isStored(url)) {
        const asset = await MessageAsset.findById(url.replace("db:", "")).lean();
        url = asset?.url ?? null;
      }
      if (url) {
        container.addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url))
        );
      }
    }
  }

  // Imagem no final se não havia marcador [imagem]
  if (config.block?.image && !imagePlaced) {
    let url = config.block.image;
    if (isStored(url)) {
      const asset = await MessageAsset.findById(url.replace("db:", "")).lean();
      url = asset?.url ?? null;
    }
    if (url) {
      container.addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url))
      );
    }
  }

  return [container];
}

/** Monta a mensagem V2 do anúncio do ganhador. */
function buildWinMessage(config, { mention, coins, guildName }) {
  const rawText = resolveWinText(config.winText, { mention, coins, guildName });
  const container = new ContainerBuilder();

  const colorVal = colorValue(config.winColor ?? "verde");
  if (colorVal) container.setAccentColor(colorVal);

  const chunks = chunkText(rawText);
  for (const chunk of chunks) {
    if (chunk.type === "text") container.addTextDisplayComponents(text(chunk.value));
    else if (chunk.type === "sep") container.addSeparatorComponents(divider(chunk.large));
  }

  return [container];
}

// ---- lógica principal ----

/**
 * Dispara o evento no canal configurado:
 * 1. Envia a embed
 * 2. Abre a janela de participação
 * 3. Ao fim da janela, sorteia o ganhador e anuncia
 */
async function fireEvent(client, guildId) {
  const config = await getConfig(guildId);
  if (!config.enabled || !config.channelId) return;

  // Se já há um evento ativo, não dispara outro
  if (config.activeMessageId) return;

  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;

  const channel = guild.channels.cache.get(config.channelId);
  if (!channel?.isTextBased()) return;

  // Envia a embed
  let sent;
  try {
    const components = await buildEventMessage(config, guild);
    sent = await channel.send({ components, flags: V2 });
  } catch {
    return;
  }

  // Salva estado do evento ativo
  await updateConfig(guildId, {
    activeMessageId: sent.id,
    activeChannelId: channel.id,
    activeAt: new Date(),
    participants: [],
  });

  // Timer da janela de participação
  const winTimer = setTimeout(
    () => closeEvent(client, guildId, sent),
    config.windowMs
  );
  windows.set(guildId, winTimer);
}

/**
 * Encerra o evento: sorteia o ganhador entre os participantes e anuncia.
 */
async function closeEvent(client, guildId, eventMessage) {
  windows.delete(guildId);

  const config = await getConfig(guildId);
  if (!config.activeMessageId) return;

  const guild = client.guilds.cache.get(guildId);
  const channel = guild?.channels.cache.get(config.activeChannelId || config.channelId);

  await clearActive(guildId);

  if (!config.participants?.length || !channel) return;

  // Sorteia
  const winnerId = config.participants[randomInt(0, config.participants.length - 1)];
  const coins    = randomInt(config.coinsMin, config.coinsMax);
  const mention  = `<@${winnerId}>`;

  // TODO: creditar moedas no sistema de economia (WalletService.add(guildId, winnerId, coins))

  const components = buildWinMessage(config, { mention, coins, guildName: guild.name });
  try {
    await channel.send({ components, flags: V2 });
  } catch { /* canal pode ter sido deletado */ }
}

// ---- API pública ----

/**
 * (Re)inicia o timer de intervalo para um servidor.
 * Chame ao ligar o evento ou mudar o intervalo.
 */
async function startTimer(client, guildId) {
  stopTimer(guildId);
  const config = await getConfig(guildId);
  if (!config.enabled) return;

  // Dispara na primeira vez depois do intervalo completo
  const t = setInterval(() => fireEvent(client, guildId), config.intervalMs);
  timers.set(guildId, t);
}

/** Para o timer de intervalo (e a janela ativa, se houver). */
function stopTimer(guildId) {
  const t = timers.get(guildId);
  if (t) { clearInterval(t); timers.delete(guildId); }

  const w = windows.get(guildId);
  if (w) { clearTimeout(w); windows.delete(guildId); }
}

/**
 * Lida com uma mensagem de texto recebida: verifica se é o comando do evento,
 * adiciona o participante e reage com o emoji configurado.
 * Chamado pelo messageCreate listener.
 */
async function handleMessage(message) {
  if (message.author.bot || !message.guild) return;

  const guildId = message.guild.id;
  const config  = await getConfig(guildId);

  if (!config.enabled || !config.activeMessageId) return;
  if (message.channelId !== (config.activeChannelId || config.channelId)) return;

  // Detecta o prefixo em tempo de execução
  const prefix = message.client._prefix ?? "n!";
  const trigger = `${prefix}${config.command}`.toLowerCase();
  if (message.content.trim().toLowerCase() !== trigger) return;

  // Reage com o emoji configurado
  try {
    const emoji = parseEmoji(config.reactionEmoji);
    await message.react(emoji.value ?? config.reactionEmoji);
  } catch { /* emoji inválido ou sem permissão */ }

  // Registra participação
  await addParticipant(guildId, message.author.id);
}

/**
 * Inicializa os timers de todos os servidores com evento ativo.
 * Chame no ready do bot.
 */
async function initAll(client) {
  const EventoMoedas = require("../../database/models/EventoMoedas");
  const docs = await EventoMoedas.find({ enabled: true }).lean();

  // Limpa estados de eventos que ficaram "presos" antes do restart
  for (const doc of docs) {
    if (doc.activeMessageId) {
      await clearActive(doc.guildId);
    }
    startTimer(client, doc.guildId);
  }
}

module.exports = { startTimer, stopTimer, handleMessage, initAll, fireEvent };
