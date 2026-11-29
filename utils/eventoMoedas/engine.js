const { MessageFlags } = require("discord.js");
const { getConfig, getBlock, updateConfig, clearActive, addParticipant } = require("./store");
const { renderDraft } = require("../msgBuilder/render");
const { newBlock, LIMITS } = require("../msgBuilder/store");
const { getPrefix, DEFAULT_PREFIX } = require("../getPrefix");
const { DEFAULT_EMBED_TEXT, DEFAULT_WIN_TEXT } = require("./defaults");

// ---- timers ----
// Um timer por guildId: agenda o próximo evento.
const timers   = new Map(); // guildId → NodeJS.Timeout (interval timer)
const windows  = new Map(); // guildId → NodeJS.Timeout (window close timer)

// ---- helpers ----

const V2 = MessageFlags.IsComponentsV2;

function formatMs(ms) {
  if (ms < 60_000) return `${Math.round(ms / 1000)} segundos`;
  const m = Math.round(ms / 60_000);
  return m === 1 ? "1 minuto" : `${m} minutos`;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function prefixOf(guildId) {
  try {
    return (await getPrefix(guildId)) || DEFAULT_PREFIX;
  } catch {
    return DEFAULT_PREFIX;
  }
}

// Troca {variavel} pelo valor (variáveis desconhecidas ficam como estão)
const fill = (raw, vars) => String(raw).replace(/\{(\w+)\}/g, (m, key) => (key in vars ? String(vars[key]) : m));

/**
 * Monta a mensagem (Components V2) de um bloco do editor, com o mesmo renderizador do n!msg.
 * Se o bloco configurado não gerar nada (ex.: formato "Só imagem" sem imagem), usa o visual padrão.
 */
async function renderBlock(block, { defaultText, defaultColor = null, vars }) {
  const make = (fallback) => {
    const b = { ...newBlock(), ...(block ?? {}), buttons: [] };
    if (fallback) Object.assign(b, { layout: "box", image: null, thumb: null, text: "" });
    b.text = fill(String(b.text ?? "").trim() ? b.text : defaultText, vars);
    if (b.color === "none") b.color = null;
    else if (!b.color) b.color = defaultColor;
    return { blocks: [b], audio: { source: null, name: null } };
  };

  let report = await renderDraft(make(false), { withData: true });
  if (!report.components.length || report.count > LIMITS.components) {
    report = await renderDraft(make(true), { withData: true });
  }
  return { components: report.components, files: report.files };
}

/** Mensagem do evento (embed periódica). Devolve { components, files }. */
async function buildEventMessage(config, guild) {
  const prefix = await prefixOf(guild.id);
  return renderBlock(getBlock(config, "embed"), {
    defaultText: DEFAULT_EMBED_TEXT,
    vars: {
      comando: `${prefix}${config.command}`,
      janela: formatMs(config.windowMs),
      servidor: guild.name,
    },
  });
}

/** Mensagem do ganhador. Devolve { components, files }. */
async function buildWinMessage(config, { mention, coins, guildName }) {
  return renderBlock(getBlock(config, "win"), {
    defaultText: DEFAULT_WIN_TEXT,
    defaultColor: "verde",
    vars: { ganhador: mention, moedas: coins, servidor: guildName },
  });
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
    const { components, files } = await buildEventMessage(config, guild);
    sent = await channel.send({ components, files, flags: V2, allowedMentions: { parse: [] } });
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

  try {
    const { components, files } = await buildWinMessage(config, { mention, coins, guildName: guild.name });
    await channel.send({ components, files, flags: V2, allowedMentions: { users: [winnerId] } });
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

  // Prefixo do servidor (pode ter sido trocado em Aparência)
  const prefix = await prefixOf(guildId);
  const trigger = `${prefix}${config.command}`.toLowerCase();
  if (message.content.trim().toLowerCase() !== trigger) return;

  // Reage com o emoji configurado
  // O discord.js entende tanto o emoji unicode quanto o formato <:nome:id> / <a:nome:id>
  try {
    await message.react(config.reactionEmoji || "🪙");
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

module.exports = { startTimer, stopTimer, handleMessage, initAll, fireEvent, buildEventMessage, buildWinMessage };
