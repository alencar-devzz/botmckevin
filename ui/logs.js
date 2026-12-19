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
const { addCollapsible } = require("../utils/collapsible");
const { LOG_CATEGORIES, LOG_KEYS } = require("../utils/logs/categories");

const text = (content) => new TextDisplayBuilder().setContent(content);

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

// Tela inicial: título, subtítulo e o select com o que dá para fazer
function buildLogsPanel(guild, all, enabled = true) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Logs e registros"),
    text("-# Defina para onde vão os registros de mensagens, moderação, calls, canais e mais."),
    text(`-# Sistema: **${enabled ? "ativado" : "desativado"}**${enabled ? "" : " · nenhum log está sendo enviado"}`)
  );

  const select = new StringSelectMenuBuilder()
    .setCustomId("logs_home")
    .setPlaceholder("Selecione uma opção.")
    .addOptions(
      {
        label: "Criar canais e definir automaticamente. (Recomendado)",
        description: "O bot irá configurar tudo automaticamente.",
        value: "auto",
      },
      {
        label: "Configurar manualmente.",
        description: "Configure você mesmo os canais desejados.",
        value: "manual",
      },
      {
        label: "Situação atual.",
        description: "Veja o canal e o estado de cada tipo de log.",
        value: "status",
      },
      {
        label: "Enviar teste.",
        description: "Envie um log de teste para conferir se está funcionando.",
        value: "test",
      },
      {
        label: "Ajustes por tipo de log.",
        description: "Ativar, ignorar bots, remover canal e canal único.",
        value: "advanced",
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
  addBackButton(selectContainer, "back_geral");

  return [header, selectContainer];
}

// Escolha da estrutura (criação automática)
function buildLogsStructurePanel() {
  const header = tabHeader("Estrutura dos logs", "Estrutura dos logs");

  const info = new ContainerBuilder().addTextDisplayComponents(
    text("**Categoria com canais**"),
    text("Cada tipo de log ganha um canal de texto próprio dentro da categoria Logs.\n-# Mais simples, cada log separado."),
    text("**Categoria com fórum (tópico)**"),
    text("A categoria Logs recebe um fórum e cada tipo de log vira um tópico dentro dele.\n-# Mais organizado, tudo centralizado num fórum.")
  );

  const select = new StringSelectMenuBuilder()
    .setCustomId("logs_structure")
    .setPlaceholder("Escolha a estrutura...")
    .addOptions(
      { label: "Categoria com canais", description: "Canais de texto separados", value: "channels" },
      { label: "Categoria com fórum (tópico)", description: "Fórum com threads de logs", value: "forum" }
    );

  const selectContainer = new ContainerBuilder().addActionRowComponents(
    new ActionRowBuilder().addComponents(select)
  );
  addBackButton(selectContainer, "logs_back");

  return [header, info, selectContainer];
}

// Configuração manual: um select de canal para cada tipo de log (salva ao escolher).
// Os selects ficam dentro de um Collapsible (seta que expande). Título e subtítulo aparecem recolhidos;
// expanded = true mantém aberto (usado ao reabrir a tela depois de escolher um canal).
function buildLogsManualPanel(guild, all, structure = "channels", { expanded = false } = {}) {
  const header = tabHeader("Configuração manual", "Configuração manual");
  header.addTextDisplayComponents(text("-# Escolha o canal de cada tipo de log. Deixe em branco para desativar aquele tipo."));

  // label/description do Collapsible são texto puro (o "-#" não funciona ali): a description faz o papel de subtítulo
  const selects = new ContainerBuilder();
  addCollapsible(selects, [
    {
      label: "Selecionar canais dos logs",
      description: "Toque para abrir e escolher o canal de cada tipo de log.",
      expanded,
      components: LOG_KEYS.map((key) =>
        channelSelect(`logs_manual:${key}`, all[key], guild, `${LOG_CATEGORIES[key].label} — escolha um canal`, {
          optional: true,
        })
      ),
    },
  ]);

  const structureSelect = new StringSelectMenuBuilder()
    .setCustomId("logs_pref")
    .setPlaceholder("Estrutura para auto...")
    .addOptions(
      {
        label: "Categoria com canais",
        description: "Canais de texto separados",
        value: "channels",
        default: structure !== "forum",
      },
      {
        label: "Categoria com fórum (tópico)",
        description: "Fórum com threads de logs",
        value: "forum",
        default: structure === "forum",
      }
    );

  const pref = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Estrutura para criação automática**"),
      text("-# Usada quando o bot criar os canais por você.")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(structureSelect));
  addBackButton(pref, "logs_back");

  return [header, selects, pref];
}

// Situação atual: canal e estado de cada tipo de log
function buildLogsStatusPanel(guild, all, enabled = true) {
  const header = tabHeader("Situação atual", "Situação atual");
  header.addTextDisplayComponents(
    text(`-# Sistema: **${enabled ? "ativado" : "desativado"}**${enabled ? "" : " · nenhum log está sendo enviado"}`)
  );

  const list = new ContainerBuilder().addTextDisplayComponents(
    text(
      LOG_KEYS.map((key) => {
        const cfg = all[key];
        const where = cfg.channelId ? `<#${cfg.channelId}>` : "`—`";
        return `**${LOG_CATEGORIES[key].label}:** ${where} · ${stateOf(cfg)}`;
      }).join("\n")
    )
  );
  addBackButton(list, "logs_back");

  return [header, list];
}

// Enviar teste: escolhe um tipo (ou todos) e o bot manda um log de teste
function buildLogsTestPanel(guild, all) {
  const header = tabHeader("Enviar teste", "Enviar teste");
  header.addTextDisplayComponents(text("-# Escolha qual tipo de log testar. O teste é enviado no canal configurado."));

  const select = new StringSelectMenuBuilder()
    .setCustomId("logs_testsel")
    .setPlaceholder("Selecione o que testar.")
    .addOptions(
      {
        label: "Todos os tipos configurados",
        description: "Envia um teste em cada canal definido.",
        value: "all",
      },
      ...LOG_KEYS.map((key) => {
        const cfg = all[key];
        const channel = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;
        return {
          label: LOG_CATEGORIES[key].label,
          description: (channel ? `${stateOf(cfg)} em #${channel.name}` : stateOf(cfg)).slice(0, 100),
          value: key,
        };
      })
    );

  const container = new ContainerBuilder().addActionRowComponents(new ActionRowBuilder().addComponents(select));
  addBackButton(container, "logs_back");

  return [header, container];
}

// Ajustes por tipo de log (ativar, ignorar bots, remover canal) e canal único
function buildLogsAdvancedPanel(guild, all) {
  const header = tabHeader("Ajustes por tipo de log", "Ajustes por tipo de log");
  header.addTextDisplayComponents(text("-# Escolha um tipo de log para ativar, ignorar bots ou criar o canal."));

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
  const header = tabHeader(info.label, info.label);
  header.addTextDisplayComponents(
    text(
      `-# Escolha o canal onde os registros serão enviados. Atual: ${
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
    text("**O que é registrado**"),
    text(info.events.map((line) => `• ${line}`).join("\n"))
  );
  if (!info.noIgnoreBots) events.addTextDisplayComponents(text(`-# Ignorar bots: ${info.botsHint}`));
  addBackButton(events, "logs_adv");

  return [header, selectContainer, actions, events];
}

// ---------- Canal único para todos os logs ----------

function buildLogsAllPanel(guild) {
  const header = tabHeader("Canal único", "Canal único");
  header.addTextDisplayComponents(text("-# Todas as categorias passam a enviar os logs para o canal escolhido e ficam ativas."));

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
  buildLogsStatusPanel,
  buildLogsTestPanel,
  buildLogCategoryPanel,
  buildLogsAllPanel,
};
