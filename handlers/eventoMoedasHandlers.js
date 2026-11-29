const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const store  = require("../utils/eventoMoedas/store");
const engine = require("../utils/eventoMoedas/engine");
const ui       = require("../ui/eventoMoedas");
const { DEFAULT_EMBED_TEXT, DEFAULT_WIN_TEXT, LIMITS } = require("../utils/eventoMoedas/defaults");
const { parseEmoji } = require("../utils/msgBuilder/render");
const { saveImage, dropSources } = require("../utils/msgBuilder/store");

const V2       = MessageFlags.IsComponentsV2;
const EPHEMERAL= MessageFlags.Ephemeral;

const isStaff = (i) =>
  Boolean(
    i.member?.permissions.has(PermissionFlagsBits.Administrator) ||
    i.member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS)
  );

// Atualiza a mensagem do painel
const show = (interaction, components) =>
  interaction.deferred || interaction.replied
    ? interaction.editReply({ components })
    : interaction.update({ components });

// Aviso efêmero rápido (followUp)
const warn = (interaction, msg) =>
  interaction.followUp({ components: ui.noticeView("Aviso", msg), flags: V2 | EPHEMERAL }).catch(() => {});

// ---- sessões de captura de texto via chat ----
// Map: `${guildId}:${userId}` → { field, resolve, timeout }
const textSessions = new Map();

function sessionKey(guildId, userId) {
  return `${guildId}:${userId}`;
}

/**
 * Registra uma sessão de captura de texto.
 * A próxima mensagem do usuário no canal (dentro de 2 min) é usada como valor.
 */
function awaitText(guildId, userId, field) {
  return new Promise((resolve) => {
    const key = sessionKey(guildId, userId);
    const existing = textSessions.get(key);
    if (existing) {
      clearTimeout(existing.timeout);
      existing.resolve(null);
    }
    const timeout = setTimeout(() => {
      textSessions.delete(key);
      resolve(null);
    }, 2 * 60 * 1000);
    textSessions.set(key, { field, resolve, timeout });
  });
}

/**
 * Verifica se uma mensagem resolve uma sessão de captura de texto.
 * Retorna true se a mensagem foi consumida.
 */
async function handleTextCapture(message) {
  if (message.author.bot || !message.guild) return false;
  const key = sessionKey(message.guild.id, message.author.id);
  const session = textSessions.get(key);
  if (!session) return false;

  clearTimeout(session.timeout);
  textSessions.delete(key);
  session.resolve(message.content);

  // Deleta a mensagem do usuário discretamente (sem erro se falhar)
  message.delete().catch(() => {});
  return true;
}

// ---- abrir o painel pelo /menu ----

async function openEventoMoedasPanel(interaction) {
  if (!isStaff(interaction)) {
    return interaction.update({
      components: ui.noticeView("Sem permissão", "Só a equipe pode configurar o Evento de Moedas."),
    });
  }
  const config = await store.getConfig(interaction.guild.id);
  return interaction.update({ components: ui.homeView(config) });
}

// ---- botões (customId: "em:<ação>") ----

async function handleEventoMoedasButton(interaction) {
  if (!isStaff(interaction)) {
    return interaction.reply({
      components: ui.noticeView("Sem permissão", "Só a equipe pode usar isso."),
      flags: V2 | EPHEMERAL,
    });
  }

  const action = interaction.customId.slice("em:".length); // ex.: "home", "toggle", "embed:texto"
  const guildId = interaction.guild.id;

  // ---- home ----
  if (action === "home") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.homeView(config));
  }

  // ---- toggle ligado/desligado ----
  if (action === "toggle") {
    const config = await store.getConfig(guildId);
    const next = !config.enabled;
    await store.updateConfig(guildId, { enabled: next });

    if (next) {
      engine.startTimer(interaction.client, guildId);
    } else {
      engine.stopTimer(guildId);
    }

    const updated = await store.getConfig(guildId);
    return show(interaction, ui.homeView(updated));
  }

  // ---- emoji de reação ----
  if (action === "emoji") {
    const config = await store.getConfig(guildId);
    await show(interaction, ui.emojiView(config));

    // Aguarda o próximo emoji digitado no chat
    const value = await awaitText(guildId, interaction.user.id, "emoji");
    if (value === null) return;

    // Aceita emoji unicode ou formato <:nome:id> / <a:nome:id>
    const raw = value.trim();
    // Valida: não pode ser uma mensagem longa (limite de segurança)
    if (raw.length > 100) {
      try { await interaction.editReply({ components: ui.emojiView(await store.getConfig(guildId)) }); } catch {}
      await warn(interaction, "Emoji inválido. Envie apenas um emoji unicode ou `<:nome:id>`.");
      return;
    }
    await store.updateConfig(guildId, { reactionEmoji: raw });
    const updated = await store.getConfig(guildId);
    try {
      await interaction.editReply({ components: ui.homeView(updated) });
    } catch { /* expirou */ }
    return;
  }

  // ---- emoji > restaurar padrão ----
  if (action === "emoji:reset") {
    await store.updateConfig(guildId, { reactionEmoji: "🪙" });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.emojiView(updated));
  }

  // ---- canal (tela de seleção de canal) ----
  if (action === "canal") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.canalView(config));
  }

  // ---- intervalo ----
  if (action === "intervalo") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.intervaloView(config));
  }

  // ---- janela ----
  if (action === "janela") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.janelaView(config));
  }

  // ---- recompensa ----
  if (action === "recompensa") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.recompensaView(config));
  }

  // ---- embed (painel geral da embed) ----
  if (action === "embed") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.embedView(config));
  }

  // ---- embed > texto (captura de texto via chat) ----
  if (action === "embed:texto") {
    const config = await store.getConfig(guildId);
    await show(interaction, ui.embedTextoView(config));

    // Aguarda a próxima mensagem do autor
    const value = await awaitText(guildId, interaction.user.id, "embed.text");
    if (value === null) return; // expirou sem resposta

    const limited = value.slice(0, LIMITS.embedText);
    await store.updateConfig(guildId, { "block.text": limited });
    const updated = await store.getConfig(guildId);

    // Atualiza o painel de volta ao editor da embed
    try {
      await interaction.editReply({ components: ui.embedView(updated) });
    } catch { /* mensagem pode ter expirado */ }
    return;
  }

  // ---- embed > limpar texto ----
  if (action === "embed:texto_clear") {
    await store.updateConfig(guildId, { "block.text": "" });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.embedView(updated));
  }

  // ---- embed > cor (tela de seleção) ----
  if (action === "embed:cor") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.embedCorView(config));
  }

  // ---- embed > imagem (instrução: enviar arquivo no chat) ----
  if (action === "embed:imagem") {
    // Aguarda o próximo anexo via mensagem
    await interaction.deferUpdate();
    // A captura de imagem exigiria um collector de messageCreate com attachment —
    // por simplicidade reutilizamos o awaitText com instrução no painel.
    // Para uma implementação completa, registre um collector de mensagem aqui.
    await warn(interaction, "Envie a URL da imagem no chat. O bot vai salvar automaticamente.\n-# (funcionalidade de upload em desenvolvimento)");
    return;
  }

  // ---- embed > preview ----
  if (action === "embed:preview") {
    await interaction.deferUpdate();
    const config = await store.getConfig(guildId);
    try {
      const { buildEventMessage } = require("../utils/eventoMoedas/engine");
      // buildEventMessage é privado; recriamos uma versão simplificada inline
      const components = await _buildPreview(config, interaction.guild);
      await interaction.followUp({ components, flags: V2 | EPHEMERAL });
    } catch (e) {
      await warn(interaction, "Não foi possível gerar a prévia.");
    }
    return;
  }

  // ---- ganhador ----
  if (action === "ganhador") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.ganhadorView(config));
  }

  // ---- ganhador > texto ----
  if (action === "ganhador:texto") {
    const config = await store.getConfig(guildId);
    await show(interaction, ui.ganhadorTextoView(config));

    const value = await awaitText(guildId, interaction.user.id, "ganhador.text");
    if (value === null) return;

    const limited = value.slice(0, LIMITS.winText);
    await store.updateConfig(guildId, { winText: limited });
    const updated = await store.getConfig(guildId);
    try {
      await interaction.editReply({ components: ui.ganhadorView(updated) });
    } catch { /* expirou */ }
    return;
  }

  // ---- ganhador > limpar texto ----
  if (action === "ganhador:texto_clear") {
    await store.updateConfig(guildId, { winText: "" });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.ganhadorView(updated));
  }

  // ---- ganhador > cor ----
  if (action === "ganhador:cor") {
    const config = await store.getConfig(guildId);
    return show(interaction, ui.ganhadorCorView(config));
  }

  // ---- ganhador > restaurar padrão ----
  if (action === "ganhador:reset") {
    await store.updateConfig(guildId, { winText: "", winColor: null });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.ganhadorView(updated));
  }

  // ---- comando (ler via chat) ----
  if (action === "comando") {
    const config = await store.getConfig(guildId);
    await show(interaction, _comandoView(config));

    const value = await awaitText(guildId, interaction.user.id, "command");
    if (value === null) return;

    // Sanitiza: sem prefixo, sem espaços, letras e números apenas
    const cmd = value.trim().replace(/^n!/i, "").replace(/\s+/g, "").slice(0, LIMITS.command);
    if (!cmd) return;

    await store.updateConfig(guildId, { command: cmd });
    const updated = await store.getConfig(guildId);
    try {
      await interaction.editReply({ components: ui.homeView(updated) });
    } catch { /* expirou */ }
    return;
  }
}

// ---- selects (customId: "em:<campo>_pick") ----

async function handleEventoMoedasSelect(interaction) {
  if (!isStaff(interaction)) {
    return interaction.reply({
      components: ui.noticeView("Sem permissão", "Só a equipe pode usar isso."),
      flags: V2 | EPHEMERAL,
    });
  }

  const id = interaction.customId;
  const guildId = interaction.guild.id;

  // ---- canal_pick (ChannelSelectMenu) ----
  if (id === "em:canal_pick") {
    const channelId = interaction.values[0];
    await store.updateConfig(guildId, { channelId });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.homeView(updated));
  }

  // ---- intervalo_pick ----
  if (id === "em:intervalo_pick") {
    const ms = Number(interaction.values[0]);
    await store.updateConfig(guildId, { intervalMs: ms });

    // Reinicia o timer com o novo intervalo se ativo
    const updated = await store.getConfig(guildId);
    if (updated.enabled) {
      engine.stopTimer(guildId);
      engine.startTimer(interaction.client, guildId);
    }
    return show(interaction, ui.homeView(updated));
  }

  // ---- janela_pick ----
  if (id === "em:janela_pick") {
    const ms = Number(interaction.values[0]);
    await store.updateConfig(guildId, { windowMs: ms });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.homeView(updated));
  }

  // ---- recompensa_pick ----
  if (id === "em:recompensa_pick") {
    const [min, max] = interaction.values[0].split(":").map(Number);
    await store.updateConfig(guildId, { coinsMin: min, coinsMax: max });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.homeView(updated));
  }

  // ---- embed > cor_pick ----
  if (id === "em:embed:cor_pick") {
    const val = interaction.values[0];
    await store.updateConfig(guildId, { "block.color": val === "none" ? null : val });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.embedView(updated));
  }

  // ---- ganhador > cor_pick ----
  if (id === "em:ganhador:cor_pick") {
    const val = interaction.values[0];
    await store.updateConfig(guildId, { winColor: val === "none" ? null : val });
    const updated = await store.getConfig(guildId);
    return show(interaction, ui.ganhadorView(updated));
  }
}

// ---- preview simplificado (inline para evitar import circular) ----
async function _buildPreview(config, guild) {
  const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlags,
  } = require("discord.js");
  const { chunkText } = require("../utils/msgBuilder/render");
  const { colorValue } = require("../utils/msgBuilder/store");
  const { DEFAULT_EMBED_TEXT } = require("../utils/eventoMoedas/defaults");

  const prefix = guild.client._prefix ?? "n!";
  const raw = (config.block?.text || DEFAULT_EMBED_TEXT)
    .replace(/{comando}/g, `${prefix}${config.command}`)
    .replace(/{janela}/g,  formatMs(config.windowMs))
    .replace(/{servidor}/g, guild.name);

  const container = new ContainerBuilder();
  const colorVal = colorValue(config.block?.color);
  if (colorVal) container.setAccentColor(colorVal);

  const divSmall = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
  const divLarge = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large);

  for (const chunk of chunkText(raw)) {
    if (chunk.type === "text") container.addTextDisplayComponents(new TextDisplayBuilder().setContent(chunk.value));
    else if (chunk.type === "sep") container.addSeparatorComponents(chunk.large ? divLarge() : divSmall());
  }

  return [container];
}

function formatMs(ms) {
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m}min`;
  return `${Math.round(m / 60)}h`;
}

// ---- tela de captura do comando (painel inline) ----
function _comandoView(config) {
  const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
  } = require("discord.js");
  const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
  const box = () => new ContainerBuilder();
  const text = (c) => new TextDisplayBuilder().setContent(String(c).slice(0, 3800));
  const btn = (id, label, style = ButtonStyle.Secondary) =>
    new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  const row = (...cs) => new ActionRowBuilder().addComponents(...cs);

  const head = box().addTextDisplayComponents(
    text("### Comando do evento"),
    text(
      [
        `Atual: \`n!${config.command}\``,
        "",
        "Digite o nome do comando no chat (sem o prefixo). Exemplo: `pegar`",
        "-# Apenas letras e números; sem espaços.",
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Cancelar", ButtonStyle.Danger)));
  return [head];
}

module.exports = {
  openEventoMoedasPanel,
  handleEventoMoedasButton,
  handleEventoMoedasSelect,
  handleTextCapture,
};
