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

const SELECT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread];

function channelSelect(customId, cfg, guild, placeholder, { optional = false } = {}) {
  const select = new ChannelSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setChannelTypes(...SELECT_TYPES)
    .setMinValues(optional ? 0 : 1)
    .setMaxValues(1);
  const current = cfg?.channelId ? guild.channels.cache.get(cfg.channelId) : null;
  if (current && SELECT_TYPES.includes(current.type)) select.setDefaultChannels(current.id);
  return new ActionRowBuilder().addComponents(select);
}

// ---------- Painel principal de logs ----------

const ICON = {
  auto: { name: "reload2", id: "1576686116386381984" },
  manual: { name: "settings2", id: "1579714999436185761" },
  advanced: { name: "pencil4", id: "1579704719960580226" },
  channels: { name: "hashtag", id: "1576686055740932290" },
  forum: { name: "note", id: "1576685963382489248" },
};

// Tela inicial: título, texto e o select com as formas de configurar
function buildLogsPanel(guild, all, enabled = true) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Logs e registros"),
    text("-# Defina para onde vão os registros de mensagens, moderação, calls, canais e mais."),
    text(
      `Neste sistema você pode configurar manualmente os canais onde o bot irá registrar os eventos que acontecem no servidor (banimentos, manipulação de cargos e canais, mensagens editadas e apagadas, etc.) ou, se preferir, selecionar a opção de criar e definir esses canais **automaticamente (recomendado)**. Utilize o menu abaixo para configurar.${
        enabled ? "" : "\n-# O sistema está **desativado**: nenhum log está sendo enviado."
      }`
    )
  );

  const select = new StringSelectMenuBuilder()
    .setCustomId("logs_home")
    .setPlaceholder("Selecione uma opção.")
    .addOptions(
      {
        label: "Criar canais e definir automaticamente. (Recomendado)",
        description: "O bot irá configurar tudo automaticamente.",
        value: "auto",
        emoji: { ...ICON.auto },
      },
      {
        label: "Configurar manualmente.",
        description: "Configure você mesmo os canais desejados.",
        value: "manual",
        emoji: { ...ICON.manual },
      },
      {
        label: "Ajustes por tipo de log.",
        description: "Ativar, ignorar bots, testar e canal único.",
        value: "advanced",
        emoji: { ...ICON.advanced },
      }
    );

  // Container só com o select. O botão Ativar/Desativar sobe para o canto do título (ui/breadcrumb.js)
  const selectContainer = new ContainerBuilder()
    .addActionRowComponents(new ActionRowBuilder().addComponents(select))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        button("logs_master", enabled ? "Desativar" : "Ativar", {
          style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
        })
      )
    );
  addBackButton(selectContainer, "back_moderacao");

  return [header, selectContainer];
}

// Escolha da estrutura (criação automática)
function buildLogsStructurePanel() {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Escolha a estrutura"),
    text("-# Como você quer organizar os registros?")
  );

  const info = new ContainerBuilder().addTextDisplayComponents(
    text(
      "**Categoria com canais**\nCada tipo de log tem seu próprio canal de texto dentro de uma categoria. Ex: `#mensagens`, `#cargos`, `#banimentos`.\n-# Mais simples, cada log separado."
    ),
    text(
      "**Categoria com fórum (tópico)**\nUm canal de fórum dentro da categoria, e cada tipo de log vira um post/thread dentro dele.\n-# Mais organizado, tudo centralizado num fórum."
    )
  );

  const select = new StringSelectMenuBuilder()
    .setCustomId("logs_structure")
    .setPlaceholder("Escolha a estrutura...")
    .addOptions(
      {
        label: "Categoria com canais",
        description: "Canais de texto separados",
        value: "channels",
        emoji: { ...ICON.channels },
      },
      {
        label: "Categoria com fórum (tópico)",
        description: "Fórum com threads de logs",
        value: "forum",
        emoji: { ...ICON.forum },
      }
    );

  const selectContainer = new ContainerBuilder().addActionRowComponents(
    new ActionRowBuilder().addComponents(select)
  );
  addBackButton(selectContainer, "logs_back");

  return [header, info, selectContainer];
}

// Configuração manual: um select de canal para cada tipo de log (salva ao escolher)
function buildLogsManualPanel(guild, all, structure = "channels") {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Configuração manual"),
    text("-# Selecione os canais para cada tipo de log. Deixe em branco para desativar aquele tipo.")
  );

  const selects = new ContainerBuilder();
  for (const key of LOG_KEYS) {
    selects.addActionRowComponents(
      channelSelect(`logs_manual:${key}`, all[key], guild, `${LOG_CATEGORIES[key].label} — escolha um canal`, {
        optional: true,
      })
    );
  }

  const structureSelect = new StringSelectMenuBuilder()
    .setCustomId("logs_pref")
    .setPlaceholder("Estrutura para auto...")
    .addOptions(
      {
        label: "Categoria com canais",
        description: "Canais de texto separados",
        value: "channels",
        emoji: { ...ICON.channels },
        default: structure !== "forum",
      },
      {
        label: "Categoria com fórum (tópico)",
        description: "Fórum com threads de logs",
        value: "forum",
        emoji: { ...ICON.forum },
        default: structure === "forum",
      }
    );

  const pref = new ContainerBuilder()
    .addTextDisplayComponents(
      text("### Estrutura (opcional para auto)"),
      text("-# Se criar automaticamente depois, qual estrutura usar?")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(structureSelect));
  addBackButton(pref, "logs_back");

  return [header, selects, pref];
}

// Ajustes por tipo de log (ativar, ignorar bots, testar) e canal único
function buildLogsAdvancedPanel(guild, all) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Ajustes por tipo de log"),
    text("-# Escolha um tipo de log para ativar, ignorar bots, testar ou criar o canal.")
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

  const selectContainer = new ContainerBuilder().addActionRowComponents(
    new ActionRowBuilder().addComponents(select)
  );

  const extras = new ContainerBuilder().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        text("**Canal único**"),
        text("-# Envie todos os logs para o mesmo canal.")
      )
      .setButtonAccessory(button("logs_all", "Definir"))
  );
  addBackButton(extras, "logs_back");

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
  addBackButton(events, "logs_adv");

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
  addBackButton(container, "logs_adv");

  return [header, container];
}

module.exports = {
  buildLogsPanel,
  buildLogsStructurePanel,
  buildLogsManualPanel,
  buildLogsAdvancedPanel,
  buildLogCategoryPanel,
  buildLogsAllPanel,
};
