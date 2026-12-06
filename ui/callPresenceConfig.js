const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  TextInputStyle,
} = require("discord.js");
const { addBackButton } = require("./backButton");
const { textLabel, modal } = require("./modalHelpers");
const { LIMITS } = require("../utils/callPresence/store");
const { PLACEHOLDERS } = require("../utils/callPresence/engine");

// Painel do /menu: Moderação > Presença em call
// Dois recursos que funcionam separadamente: o bot conectado na call e a rotação do status do canal.

// Mesmos ícones de ativar/desativar dos outros sistemas do /menu
const ON_EMOJI = { name: "on3", id: "1576686157457264662" };
const OFF_EMOJI = { name: "off3", id: "1576686163555524619" };

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const code = (value) => "`" + String(value ?? "—").replaceAll("`", "'") + "`";

// 60 -> "1 min" · 90 -> "90s" · 3600 -> "1 h"
function formatInterval(sec) {
  if (sec % 3600 === 0) return `${sec / 3600} h`;
  if (sec % 60 === 0) return `${sec / 60} min`;
  return `${sec}s`;
}

// 60 -> "1m" · 90 -> "90s" · 3600 -> "1h" (formato que o modal aceita de volta)
function shortInterval(sec) {
  if (sec % 3600 === 0) return `${sec / 3600}h`;
  if (sec % 60 === 0) return `${sec / 60}m`;
  return `${sec}s`;
}

const toggle = (id, on, disabled = false) =>
  new ButtonBuilder()
    .setCustomId(id)
    .setEmoji(on ? ON_EMOJI : OFF_EMOJI)
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(disabled);

// Texto do recurso "Bot conectado" conforme a situação real do bot
function botLine(view) {
  const since = view.since ? Math.floor(view.since / 1000) : null;

  switch (view.status) {
    case "connected":
      return since ? `Conectado em <#${view.channelId}> <t:${since}:R>.` : `Conectado em <#${view.channelId}>.`;
    case "connecting":
      return "Conectando na call…";
    case "reconnecting":
      return "Reconectando na call…";
    default: {
      const reasons = {
        button: "desconectado pelo painel",
        member: "desconectado por um membro",
        channel_deleted: "a call foi apagada",
      };
      const reason = reasons[view.reason];
      return `O bot não entra nem permanece conectado${reason ? ` · ${reason}` : ""}.`;
    }
  }
}

// info = { channelId, channelExists, view, runtime: { text, at, error }, issues, preview }
function buildCallPresenceHome(guild, cfg, info) {
  const botOn = info.view.status !== "disconnected";
  const noChannel = !info.channelId || !info.channelExists;

  // ---------- topo ----------
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Presença em call"),
    text("-# Mantenha o bot em uma call e alterne o status do canal de voz. Os dois recursos funcionam separadamente.")
  );

  // ---------- call principal + os dois recursos ----------
  const channelLabel = info.channelId
    ? info.channelExists
      ? `<#${info.channelId}>`
      : "`Canal apagado`"
    : "`Não definido`";

  const select = new ChannelSelectMenuBuilder()
    .setCustomId("pcall_channel")
    .setPlaceholder("Selecione a call principal")
    .setChannelTypes(ChannelType.GuildVoice)
    .setMinValues(1)
    .setMaxValues(1);
  if (info.channelExists) select.setDefaultChannels(info.channelId);

  const main = new ContainerBuilder()
    .addTextDisplayComponents(
      text(`**Call principal** · ${channelLabel}`),
      text(
        noChannel
          ? "-# Escolha uma call abaixo para liberar os dois recursos."
          : "-# Trocar a call com o bot conectado leva o bot para a nova. O status também passa a ser aplicado nela."
      )
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(select))
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**Bot na call**\n-# ${botLine(info.view)}`))
        .setButtonAccessory(toggle("pcall_bot", botOn, noChannel && !botOn))
    );

  // Status da call: situação atual, último texto aplicado e falhas
  let statusLine = "O status automático do canal está desligado.";
  if (cfg.statusEnabled) {
    statusLine = `Trocando o status a cada ${formatInterval(cfg.intervalSec)}.`;
    if (info.runtime.error) statusLine += `\nFalha na última troca: ${info.runtime.error}.`;
    else if (info.runtime.text) statusLine += `\nAgora: ${code(info.runtime.text.slice(0, 100))}`;
  }

  main.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**Status da call**\n-# ${statusLine}`))
      .setButtonAccessory(toggle("pcall_status", cfg.statusEnabled, noChannel && !cfg.statusEnabled))
  );

  if (info.issues.length) {
    main.addSeparatorComponents(new SeparatorBuilder());
    main.addTextDisplayComponents(text(`-# Permissões que faltam ao bot nessa call: **${info.issues.join(", ")}**.`));
  }

  // ---------- rotação de status ----------
  const placeholders = PLACEHOLDERS.map((p) => code(`{${p.key}}`)).join(" ");
  const list = cfg.statuses.map((line, i) => `${i + 1}. ${line.slice(0, 90)}`).join("\n");

  const rotation = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text(`**Rotação de status** · a cada ${formatInterval(cfg.intervalSec)}`),
          text(`-# Variáveis: ${placeholders}`)
        )
        .setButtonAccessory(
          new ButtonBuilder().setCustomId("pcall_edit").setLabel("Editar").setStyle(ButtonStyle.Secondary)
        )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text(list));

  if (info.preview) rotation.addTextDisplayComponents(text(`-# Prévia do primeiro: ${code(info.preview.slice(0, 100))}`));

  rotation.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("pcall_now")
        .setLabel("Trocar agora")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!cfg.statusEnabled || noChannel)
    )
  );
  addBackButton(rotation, "back_moderacao");

  return [header, main, rotation];
}

// ---------- Modal: rotação de status ----------

function buildRotationModal(cfg) {
  return modal(
    "pcall_modal:rotation",
    "Rotação do status da call",
    textLabel({
      id: "statuses",
      label: "Status (um por linha)",
      description: `Até ${LIMITS.maxStatuses} textos. As variáveis aparecem no painel.`,
      style: TextInputStyle.Paragraph,
      max: 1500,
      required: true,
      value: cfg.statuses.join("\n"),
      placeholder: "{members} membros no servidor",
    }),
    textLabel({
      id: "interval",
      label: "Trocar a cada",
      description: "Ex.: 90s, 5m ou 1h. De 1 minuto até 1 hora.",
      max: 8,
      required: true,
      value: shortInterval(cfg.intervalSec),
      placeholder: "1m",
    })
  );
}

module.exports = { buildCallPresenceHome, buildRotationModal, formatInterval };
