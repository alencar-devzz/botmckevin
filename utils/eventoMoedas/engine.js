const { MessageFlags, EmbedBuilder, AttachmentBuilder } = require("discord.js");
const { getConfig, getBlock, updateConfig, clearActive, addParticipantOnce } = require("./store");
const { renderDraft, loadAssets } = require("../msgBuilder/render");
const { newBlock, LIMITS, colorValue, isStored, storedId } = require("../msgBuilder/store");
const { DEFAULT_EMBED_TEXT, DEFAULT_WIN_TEXT } = require("./defaults");
const { addCoins } = require("../carteira/store");
const { suppressMessage } = require("../logs/suppress");

// ---- timers ----
// Um timer por guildId: agenda o próximo evento.
const timers   = new Map(); // guildId → NodeJS.Timeout (interval timer)
const windows  = new Map(); // guildId → NodeJS.Timeout (window close timer)
// Mensagens de quem digitou o comando no evento atual: só são apagadas depois que a embed for apagada
const triggerQueues = new Map(); // guildId → Message[]
// Embed do evento em andamento (para o encerramento antecipado poder apagá-la depois)
const activeMessages = new Map(); // guildId → Message
// Servidores em que o encerramento antecipado (após o 1º comando) já foi agendado neste evento
const shortened = new Set(); // guildId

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

// Troca {variavel} pelo valor (variáveis desconhecidas ficam como estão)
const fill = (raw, vars) => String(raw).replace(/\{(\w+)\}/g, (m, key) => (key in vars ? String(vars[key]) : m));

// Executa na hora (ms <= 0) ou depois do tempo informado
function later(ms, fn) {
  if (!(ms > 0)) return void Promise.resolve().then(fn).catch(() => {});
  const t = setTimeout(() => Promise.resolve().then(fn).catch(() => {}), ms);
  t.unref?.();
}

// Apaga uma mensagem (se o bot não tiver permissão ou ela já sumiu, ignora)
const dropMessage = (message) => message?.delete?.().catch(() => {});

// Apaga a mensagem de quem digitou o comando. Como foi o bot que apagou, avisa o sistema de logs antes
// para NÃO gerar "Mensagem apagada" (veja utils/logs/suppress.js).
const dropTrigger = (message) => {
  if (!message) return;
  suppressMessage(message.id);
  return dropMessage(message);
};

/**
 * Monta a mensagem (Components V2) de um bloco do editor, com o mesmo renderizador do n!msg.
 * Se o bloco configurado não gerar nada (ex.: formato "Só imagem" sem imagem), usa o visual padrão.
 */
async function renderV2(block, { defaultText, defaultColor = null, vars }) {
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
  return { components: report.components, embeds: [], files: report.files, v2: true };
}

/**
 * Monta a mesma mensagem como embed clássica do Discord.
 * - A primeira linha em formato de título (# Título, ## Título ou ### Título) vira o título da embed.
 * - [separador] vira uma linha em branco, [separador_largo] um espaço maior; [imagem] é ignorado
 *   (a imagem principal fica no rodapé da embed e a miniatura no canto).
 */
async function renderEmbed(block, { defaultText, defaultColor = null, vars }) {
  const make = (fallback) => {
    const b = { ...newBlock(), ...(block ?? {}) };
    const source = fallback || !String(b.text ?? "").trim() ? defaultText : b.text;
    let text = fill(source, vars)
      .replace(/\[separador_largo\]/gi, "\n\u200b\n\n")
      .replace(/\[separador\]/gi, "\n\n")
      .replace(/\[imagem\]/gi, "")
      .replace(/\n{4,}/g, "\n\n\n")
      .trim();

    let title = "";
    const m = text.match(/^#{1,3}[ \t]+([^\n]+)\n?/);
    if (m) {
      title = m[1].trim();
      text = text.slice(m[0].length).trim();
    }

    const color = b.color === "none" ? null : colorValue(b.color || defaultColor);
    return { title, text, color, image: fallback ? null : b.image, thumb: fallback ? null : b.thumb };
  };

  const build = async (fallback) => {
    const d = make(fallback);
    const assets = await loadAssets([d.image, d.thumb].filter(Boolean), true);
    const files = [];
    const media = (source, name) => {
      if (!source) return null;
      if (!isStored(source)) return source;
      const doc = assets.get(storedId(source));
      if (!doc) return null;
      const file = `${name}.${doc.ext}`;
      files.push(new AttachmentBuilder(Buffer.from(doc.data), { name: file }));
      return `attachment://${file}`;
    };

    const image = media(d.image, "evento-imagem");
    const thumb = media(d.thumb, "evento-miniatura");
    const embed = new EmbedBuilder();
    let filled = false;
    if (d.title) { embed.setTitle(d.title.slice(0, 256)); filled = true; }
    if (d.text) { embed.setDescription(d.text.slice(0, 4096)); filled = true; }
    if (image) { embed.setImage(image); filled = true; }
    if (thumb) embed.setThumbnail(thumb);
    if (d.color !== null && d.color !== undefined) embed.setColor(d.color);
    return { filled, embed, files };
  };

  let built = await build(false);
  if (!built.filled) built = await build(true);
  return { components: [], embeds: [built.embed], files: built.files, v2: false };
}

/** Escolhe o formato (Componentes V2 ou embed) pelo modo salvo no bloco. Devolve { components, embeds, files, v2 }. */
async function renderBlock(block, opts) {
  return block?.mode === "embed" ? renderEmbed(block, opts) : renderV2(block, opts);
}

/**
 * Converte a mensagem montada no payload de envio (channel.send / interaction.reply).
 * ephemeral: true para respostas só para quem clicou (prévia).
 */
function toPayload(built, { ephemeral = false, ...extra } = {}) {
  const eph = ephemeral ? MessageFlags.Ephemeral : 0;
  if (!built.v2) {
    const payload = { embeds: built.embeds, files: built.files, ...extra };
    if (eph) payload.flags = eph;
    return payload;
  }
  return { components: built.components, files: built.files, flags: V2 | eph, ...extra };
}

/** Mensagem do evento (embed periódica). Devolve { components, embeds, files, v2 }. */
async function buildEventMessage(config, guild) {
  return renderBlock(getBlock(config, "embed"), {
    defaultText: DEFAULT_EMBED_TEXT,
    vars: {
      comando: config.command, // texto livre, sem prefixo
      janela: formatMs(config.windowMs),
      servidor: guild.name,
    },
  });
}

/** Mensagem do ganhador. Devolve { components, embeds, files, v2 }. */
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
    const built = await buildEventMessage(config, guild);
    sent = await channel.send(toPayload(built, { allowedMentions: { parse: [] } }));
  } catch {
    return;
  }

  triggerQueues.set(guildId, []); // começa um evento novo: fila de mensagens vazia
  activeMessages.set(guildId, sent);
  shortened.delete(guildId);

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
 * Também cuida da limpeza configurada no painel (apagar a embed, enviar/apagar o ganhador depois de um tempo).
 */
async function closeEvent(client, guildId, eventMessage) {
  windows.delete(guildId);
  activeMessages.delete(guildId);
  shortened.delete(guildId);

  const config = await getConfig(guildId);
  if (!config.activeMessageId) return;

  const guild = client.guilds.cache.get(guildId);
  const channel = guild?.channels.cache.get(config.activeChannelId || config.channelId);

  await clearActive(guildId);

  // Apaga a embed do evento (com ou sem ganhador), depois do tempo configurado.
  // embedGone resolve quando a embed some: as outras exclusões esperam por ela.
  const embedGone = config.deleteEmbed
    ? new Promise((resolve) => {
        later(config.embedDeleteMs, async () => {
          try { await dropMessage(eventMessage); } finally { resolve(); }
        });
      })
    : null;

  // Mensagens de quem digitou o comando: com a exclusão da embed ligada, somem junto com ela (mesmo tempo)
  const triggers = triggerQueues.get(guildId) ?? [];
  triggerQueues.delete(guildId);
  if (triggers.length) {
    const dropTriggers = () => triggers.forEach((m) => later(embedGone ? 0 : config.triggerDeleteMs, () => dropTrigger(m)));
    if (embedGone) embedGone.then(dropTriggers);
    else dropTriggers();
  }

  if (!config.participants?.length || !channel) return;

  // Sorteia
  const winnerId = config.participants[randomInt(0, config.participants.length - 1)];
  const lo = Math.min(config.coinsMin, config.coinsMax);
  const hi = Math.max(config.coinsMin, config.coinsMax);
  const coins   = randomInt(lo, hi);
  const mention = `<@${winnerId}>`;

  // Credita as moedas na carteira do ganhador (aparece no /carteira)
  await addCoins(guildId, winnerId, coins).catch((err) => console.error("[EVENTO MOEDAS] Erro ao creditar moedas:", err));

  const announce = async () => {
    try {
      const built = await buildWinMessage(config, { mention, coins, guildName: guild.name });
      const sent = await channel.send(toPayload(built, { allowedMentions: { users: [winnerId] } }));
      if (config.deleteWin) {
        // Com a exclusão da embed ligada, some junto com ela (ou logo após o envio, se a embed já tinha sumido)
        const dropWin = () => later(embedGone ? 0 : config.winDeleteMs, () => dropMessage(sent));
        if (embedGone) embedGone.then(dropWin);
        else dropWin();
      }
    } catch { /* canal pode ter sido deletado */ }
  };

  // Envia o ganhador na hora ou depois do tempo configurado
  later(config.winSendDelayMs, announce);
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
  triggerQueues.delete(guildId);
  activeMessages.delete(guildId);
  shortened.delete(guildId);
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

  // O comando é livre (sem prefixo): vale a mensagem inteira igual ao texto configurado, sem diferenciar maiúsculas
  const trigger = String(config.command ?? "").trim().toLowerCase();
  if (!trigger || message.content.trim().toLowerCase() !== trigger) return;

  // Registra a participação uma única vez por pessoa (operação atômica no banco)
  const userId = message.author.id;
  const added = config.participants?.includes(userId) ? false : await addParticipantOnce(guildId, userId);

  const deleteTrigger = Boolean(config.deleteTrigger);
  const triggerDelay  = Number(config.triggerDeleteMs) || 0;

  // Com a exclusão da embed ligada, as mensagens somem junto com a embed (mesmo tempo);
  // senão cada uma é apagada pelo próprio tempo, a partir da mensagem da pessoa.
  const waitForEmbed = deleteTrigger && Boolean(config.deleteEmbed);

  // Só reage na primeira vez da pessoa (quem já digitou o comando não ganha outra reação).
  // Se a mensagem vai ser apagada na hora, não adianta reagir.
  // O discord.js entende tanto o emoji unicode quanto o formato <:nome:id> / <a:nome:id>
  if (added && !(deleteTrigger && !waitForEmbed && triggerDelay <= 0)) {
    try {
      await message.react(config.reactionEmoji || "🪙");
    } catch { /* emoji inválido ou sem permissão */ }
  }

  // Encerramento antecipado: a primeira pessoa a digitar o comando inicia a contagem para sortear o ganhador
  if (added && Number(config.closeAfterFirstMs) > 0 && !shortened.has(guildId)) {
    const eventMessage = activeMessages.get(guildId);
    if (eventMessage) {
      shortened.add(guildId);
      const elapsed = config.activeAt ? Date.now() - new Date(config.activeAt).getTime() : 0;
      const remaining = Math.max(0, Number(config.windowMs) - elapsed); // nunca passa do fim da janela
      const wait = Math.min(remaining, Number(config.closeAfterFirstMs));
      const current = windows.get(guildId);
      if (current) clearTimeout(current);
      windows.set(guildId, setTimeout(() => closeEvent(message.client, guildId, eventMessage), wait));
    }
  }

  // Apaga a mensagem de quem digitou o comando (também as repetidas)
  if (waitForEmbed) {
    if (!triggerQueues.has(guildId)) triggerQueues.set(guildId, []);
    triggerQueues.get(guildId).push(message);
  } else if (deleteTrigger) {
    later(triggerDelay, () => dropTrigger(message));
  }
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

module.exports = { startTimer, stopTimer, handleMessage, initAll, fireEvent, buildEventMessage, buildWinMessage, toPayload };
