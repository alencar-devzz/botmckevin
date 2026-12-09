const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  ActionRowBuilder,
} = require("discord.js");
const { stateBtn } = require("./stateBtn");
const { addBackButton } = require("./backButton");
const { LOG_CATEGORIES, LOG_KEYS } = require("../utils/logs/categories");

const text = (content) => new TextDisplayBuilder().setContent(content);

// Ícones (emojis personalizados que já existem no código) de cada categoria no select
const OPTION_ICONS = {
  mensagens: { name: "note", id: "1576685963382489248" },
  entradas: { name: "member", id: "1576685957745352939" },
  bots: { name: "settings2", id: "1579714999436185761" },
  banimentos: { name: "trash", id: "1576686145683718164" },
  castigos: { name: "clock", id: "1576686104747442348" },
  expulsoes: { name: "left2", id: "1576686022643814480" },
  calls: { name: "interaction", id: "1576686140130459881" },
  painelcalls: { name: "pencil4", id: "1579704719960580226" },
  ausentes: { name: "more", id: "1576686110333992990" },
  canais: { name: "hashtag", id: "1576686055740932290" },
  cargos: { name: "palette", id: "1579377343821254716" },
};
const DEFAULT_ICON = { name: "settings2", id: "1579714999436185761" };

function button(customId, label, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);
}

function stateOf(cfg) {
  if (!cfg.channelId) return "Sem canal";
  return cfg.enabled ? "Ativo" : "Desativado";
}

function tabHeader(title, tabName) {
  return new ContainerBuilder().addTextDisplayComponents(
    text(`## ${title}`),
    text(`-# Você está na aba de configurações de **${tabName}** do bot.`)
  );
}

function channelSelect(customId, cfg, guild, placeholder) {
  const select = new ChannelSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);
  if (cfg?.channelId && guild.channels.cache.has(cfg.channelId)) {
    select.setDefaultChannels(cfg.channelId);
  }
  return new ActionRowBuilder().addComponents(select);
}

// ---------- Painel principal de logs ----------

function buildLogsPanel(guild, all, enabled = true) {
  // Título, subtítulo e um texto curto (o caminho "Painel › Moderação › Logs" entra pelo ui/breadcrumb.js)
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Logs e registros"),
    text("-# Defina para onde vão os registros de mensagens, moderação, calls, canais e mais."),
    text(
      `Neste sistema você escolhe os canais onde o bot registra os eventos que acontecem no servidor (banimentos, cargos, canais, mensagens editadas e apagadas, calls e mais). Use o menu abaixo para configurar cada tipo de log.${
        enabled ? "" : "\n-# O sistema está **desativado**: nenhum log está sendo enviado."
      }`
    )
  );

  const select = new StringSelectMenuBuilder()
    .setCustomId("logs_menu")
    .setPlaceholder("Selecione uma opção.")
    .addOptions(
      LOG_KEYS.map((key) => {
        const cfg = all[key];
        const channel = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;
        const detail = channel ? `${stateOf(cfg)} em #${channel.name}` : stateOf(cfg);
        return {
          label: LOG_CATEGORIES[key].option,
          description: `${detail} · ${LOG_CATEGORIES[key].description}`.slice(0, 100),
          value: key,
          emoji: { ...(OPTION_ICONS[key] ?? DEFAULT_ICON) },
        };
      })
    );

  // Container só com o select, igual às imagens de referência
  const selectContainer = new ContainerBuilder().addActionRowComponents(
    new ActionRowBuilder().addComponents(select)
  );

  const extras = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text("**Canal único**"),
          text("-# Envie todos os logs para o mesmo canal.")
        )
        .setButtonAccessory(button("logs_all", "Definir"))
    )
    // O botão "Ativar"/"Desativar" vira o toggle do canto do título (ícones on4/off4) pelo ui/breadcrumb.js
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        button("logs_master", enabled ? "Desativar" : "Ativar", {
          style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
        })
      )
    );
  addBackButton(extras, "back_moderacao");

  return [header, selectContainer, extras];
}

// ---------- Uma categoria ----------

function buildLogCategoryPanel(guild, key, cfg) {
  const info = LOG_CATEGORIES[key];

  // Título, subtítulo e estado atual
  const header = new ContainerBuilder().addTextDisplayComponents(
    text(`## ${info.label}`),
    text(`-# Você está na aba de configurações de **${info.label}** do bot.`),
    text(
      `Escolha o canal onde este tipo de log será enviado. Ao escolher, a configuração já fica salva.\n-# Atual: ${
        cfg.channelId ? `<#${cfg.channelId}>` : "`Não definido`"
      } · Estado: \`${stateOf(cfg)}\``
    )
  );

  // Container só com o select de canal (placeholder no padrão "Tipo — escolha um canal")
  const selectContainer = new ContainerBuilder().addActionRowComponents(
    channelSelect(`logs_channel:${key}`, cfg, guild, `${info.label} — escolha um canal`)
  );

  const actions = new ContainerBuilder()
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        button(`logs_toggle:${key}`, cfg.enabled ? "Desativar" : "Ativar", {
          style: cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success,
        }),
        // A categoria Bots só registra bots, então não tem "Ignorar bots"
        ...(info.noIgnoreBots ? [] : [stateBtn(button(`logs_bots:${key}`, "Ignorar bots"), cfg.ignoreBots)]),
        button(`logs_test:${key}`, "Enviar teste", { disabled: !cfg.channelId }),
        button(`logs_clear:${key}`, "Remover canal", {
          style: ButtonStyle.Danger,
          disabled: !cfg.channelId,
        })
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(button(`logs_create:${key}`, "Criar canal automaticamente"))
    );

  const events = new ContainerBuilder().addTextDisplayComponents(
    text("### O que é registrado"),
    text(info.events.map((line) => `• ${line}`).join("\n"))
  );
  if (!info.noIgnoreBots) events.addTextDisplayComponents(text(`-# Ignorar bots: ${info.botsHint}`));
  addBackButton(events, "logs_back");

  return [header, selectContainer, actions, events];
}

// ---------- Canal único para todos os logs ----------

function buildLogsAllPanel(guild) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Canal único"),
    text("-# Você está na aba de configurações de **Canal único** do bot."),
    text("Todas as categorias passam a enviar os logs para o canal escolhido e ficam ativas.")
  );

  const container = new ContainerBuilder().addActionRowComponents(
    channelSelect("logs_all_channel", null, guild, "Todos os logs — escolha um canal")
  );
  addBackButton(container, "logs_back");

  return [header, container];
}

module.exports = { buildLogsPanel, buildLogCategoryPanel, buildLogsAllPanel };
