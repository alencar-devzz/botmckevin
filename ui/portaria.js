const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelType,
  ActionRowBuilder,
} = require("discord.js");
const { addBackButton } = require("./backButton");
const { VARIABLES } = require("../utils/formatMessage");
const { TOKENS } = require("../utils/portariaTemplate");
const { FIELDS, thumbLabel, resolveSettings } = require("../utils/portariaSettings");
const { colorName } = require("../utils/ticketSettings");

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));

function button(customId, label, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);
}

// Texto curto e seguro para mostrar dentro de `crase`
function short(value, max = 80) {
  if (!value) return "Não definida";
  const clean = String(value).replaceAll("`", "'").replaceAll("\n", " ");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function tabHeader(title, tabName) {
  return new ContainerBuilder().addTextDisplayComponents(
    text(`## ${title}`),
    text(`-# Você está na aba de configurações de **${tabName}** do bot.`)
  );
}

const stateOf = (enabled, ready = true) => (!ready ? "Sem configuração" : enabled ? "Ativo" : "Desativado");

function channelSelect(customId, channelId, guild, placeholder) {
  const select = new ChannelSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);
  if (channelId && guild.channels.cache.has(channelId)) select.setDefaultChannels(channelId);
  return new ActionRowBuilder().addComponents(select);
}

// Emojis do próprio bot (os mesmos do /mensagem)
const EMOJI = {
  search: { name: "search", id: "1576686122501808438" },
  more: { name: "more", id: "1576686110333992990" },
  pencil: { name: "pencil4", id: "1579704719960580226" },
};

const iconButton = (customId, emoji) =>
  new ButtonBuilder().setCustomId(customId).setEmoji(emoji).setStyle(ButtonStyle.Secondary);

// Linha que abre o editor da mensagem (a tela do editor abre direto, com o seletor, as setas e a prévia)
function editSection(kind) {
  return new SectionBuilder()
    .addTextDisplayComponents(text("**Editar a mensagem**\n-# Texto, imagens e visual da mensagem."))
    .setButtonAccessory(
      new ButtonBuilder()
        .setCustomId(`port_edopen:${kind}`)
        .setLabel("Editar")
        .setEmoji(EMOJI.pencil)
        .setStyle(ButtonStyle.Primary)
    );
}

// Prévia no mesmo estilo do /mensagem: texto à esquerda e, à direita, o botão cinza só com a lupa
function previewSection(kind) {
  return new SectionBuilder()
    .addTextDisplayComponents(text("**Prévia da mensagem**\n-# Veja o resultado completo antes de publicar."))
    .setButtonAccessory(iconButton(`port_prev:${kind}`, EMOJI.search));
}

// Linha que abre a tela de variáveis e marcadores (botão só com o ícone, do lado direito)
function variablesSection(kind) {
  return new SectionBuilder()
    .addTextDisplayComponents(
      text("**Variáveis e marcadores**\n-# Veja o que pode usar no título, na mensagem e no rodapé.")
    )
    .setButtonAccessory(iconButton(`port_vars:${kind}`, EMOJI.more));
}

const KIND_TITLES = { welcome: "Boas-vindas", leave: "Saídas", dm: "DM de boas-vindas" };

// Tela das variáveis e marcadores (a embed é atualizada ao clicar no botão; "Voltar" volta para a aba)
function buildVariablesPanel(kind, part) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Variáveis e marcadores"),
    text(`-# Use no título, na mensagem e no rodapé de **${KIND_TITLES[kind] ?? "Portaria"}**. São trocados automaticamente.`)
  );

  const list = new ContainerBuilder().addTextDisplayComponents(
    text(
      ["### Variáveis", "-# Dados de quem entrou ou saiu.", ...VARIABLES.map(([key, desc]) => `\`${key}\` · ${desc}`)].join("\n")
    ),
    text(
      ["### Marcadores", "-# Controlam o visual da mensagem.", ...TOKENS.map(([key, desc]) => `\`${key}\` · ${desc}`)].join("\n")
    )
  );
  addBackButton(list, part ? `port_vback:${kind}:${part}` : `port_vback:${kind}`);

  return [header, list];
}

// Resumo do que está configurado (o que o dono escreveu ou o padrão)
function appearanceSummary(kind, config) {
  const f = FIELDS[kind];
  const settings = resolveSettings(kind, config);
  const show = (value, fallback) => (value === "" ? `\`${fallback}\`` : `\`${short(value, 70)}\``);
  const isCustom = (field) => config[field] != null;
  const tag = (field) => (isCustom(field) ? "" : " (padrão)");

  return [
    `**Título:** ${show(settings.title, "Sem título")}${tag(f.title)}`,
    `**Mensagem:** ${show(settings.message, "Sem mensagem")}${tag(f.message)}`,
    `**Rodapé:** ${show(settings.footer, "Sem rodapé")}${tag(f.footer)}`,
    `**Cor:** ${colorName(settings.color)} · **Miniatura:** ${thumbLabel(settings.thumb)}`,
    `**Imagens:** ${settings.images.length} · **Formato:** ${settings.style === "container" ? "Container" : "Texto"}`,
  ].join("\n");
}

// ---------- Painel principal ----------

function buildPortariaPanel(guild, config) {
  const welcomeReady = Boolean(config.welcomeChannel);
  const leaveReady = Boolean(config.leaveChannel);
  const where = (id) => (id ? `<#${id}>` : "`Não definido`");

  const enabled = config.portariaEnabled !== false;

  const header = new ContainerBuilder().addTextDisplayComponents(
    text("## Portaria"),
    text("-# Defina o que acontece quando alguém entra ou sai do servidor."),
    text(`-# Sistema: **${enabled ? "ativado" : "desativado"}**${enabled ? "" : " · nada disso está acontecendo agora"}`)
  );

  // O botão "Ativar"/"Desativar" vira o toggle do canto do título (ícones on4/off4) pelo ui/breadcrumb.js
  const toggleRow = new ActionRowBuilder().addComponents(
    button("port_toggle:all", enabled ? "Desativar" : "Ativar", {
      style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
    })
  );

  const summary = new ContainerBuilder().addTextDisplayComponents(
    text("**Situação atual**"),
    text(
      [
        `**Boas-vindas:** ${where(config.welcomeChannel)} · ${stateOf(config.welcomeEnabled, welcomeReady)}`,
        `**Saídas:** ${where(config.leaveChannel)} · ${stateOf(config.leaveEnabled, leaveReady)}`,
        `**DM de boas-vindas:** ${stateOf(config.dmEnabled)}`,
        `**Cargos de bots:** ${config.botAutoRoles.length ? config.botAutoRoles.map((r) => `<@&${r}>`).join(", ") : "`Nenhum`"}`,
        `**Filtro de contas novas:** ${
          config.accountFilterEnabled ? `Ativo (mínimo de ${config.accountMinAgeDays} dia(s))` : "Desativado"
        }`,
      ].join("\n")
    )
  );
  summary.addActionRowComponents(toggleRow);

  const select = new StringSelectMenuBuilder()
    .setCustomId("port_menu")
    .setPlaceholder("Selecione uma opção")
    .addOptions(
      {
        label: "Boas-vindas",
        description: `${stateOf(config.welcomeEnabled, welcomeReady)} · Mensagem ao entrar no canal escolhido.`,
        value: "welcome",
      },
      {
        label: "Saídas",
        description: `${stateOf(config.leaveEnabled, leaveReady)} · Mensagem quando alguém sai do servidor.`,
        value: "leave",
      },
      {
        label: "DM de boas-vindas",
        description: `${stateOf(config.dmEnabled)} · Mensagem privada para quem entrou.`,
        value: "dm",
      },
      {
        label: "Cargos de bots",
        description: "Cargos automáticos só para bots que entram.",
        value: "bots",
      },
      {
        label: "Filtro de contas novas",
        description: `${config.accountFilterEnabled ? "Ativo" : "Desativado"} · Barra contas recém-criadas.`,
        value: "filter",
      }
    );

  const selectContainer = new ContainerBuilder()
    .addTextDisplayComponents(text("### Selecione abaixo"), text("-# Selecione o que deseja configurar."))
    .addActionRowComponents(new ActionRowBuilder().addComponents(select));
  addBackButton(selectContainer, "back_comunidade");

  return [header, summary, selectContainer];
}

// ---------- Boas-vindas / Saídas ----------

const KINDS = {
  welcome: {
    title: "Boas-vindas",
    channelTitle: "Canal de boas-vindas",
    channelHint: "Escolha o canal onde a mensagem de boas-vindas será enviada.",
    placeholder: "Selecione o canal de boas-vindas",
    events: [
      "Enviada quando um membro entra (bots não recebem).",
    ],
  },
  leave: {
    title: "Saídas",
    channelTitle: "Canal de saídas",
    channelHint: "Escolha o canal onde a mensagem de saída será enviada.",
    placeholder: "Selecione o canal de saídas",
    events: [
      "Enviada quando um membro sai, é expulso ou banido (bots não geram).",
    ],
  },
};

function buildGreetingPanel(guild, config, kind) {
  const info = KINDS[kind];
  const f = FIELDS[kind];
  const channelId = config[f.channel];
  const enabled = config[f.enabled];
  const ready = Boolean(channelId);

  const panel = new ContainerBuilder()
    .addTextDisplayComponents(
      text(
        [
          `### ${info.channelTitle}`,
          `-# ${info.channelHint}`,
          `-# Atual: ${channelId ? `<#${channelId}>` : "`Não definido`"} · Estado: \`${stateOf(enabled, ready)}\``,
        ].join("\n")
      )
    )
    .addActionRowComponents(channelSelect(`port_channel:${kind}`, channelId, guild, info.placeholder))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        button(`port_toggle:${kind}`, enabled ? "Desativar" : "Ativar", {
          style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
        }),
        button(`port_test:${kind}`, "Enviar teste", { disabled: !ready }),
        button(`port_clear:${kind}`, "Remover canal", { style: ButtonStyle.Danger, disabled: !ready })
      )
    );

  const options = new ContainerBuilder()
    .addTextDisplayComponents(
      text(`### Aparência da mensagem\n-# Veja como está agora. Para mudar, abra o editor.\n${appearanceSummary(kind, config)}`)
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(editSection(kind), previewSection(kind));

  const events = new ContainerBuilder().addTextDisplayComponents(
    text(
      [
        "### Como funciona",
        ...info.events.map((line) => `-# ${line}`),
        "-# Container aceita imagens e separadores; Texto é uma mensagem comum.",
      ].join("\n")
    )
  );
  events.addSeparatorComponents(new SeparatorBuilder()).addSectionComponents(variablesSection(kind));
  addBackButton(events, "port_back");

  return [tabHeader(info.title, info.title), panel, options, events];
}

// ---------- DM de boas-vindas ----------

function buildDmPanel(guild, config) {
  const enabled = config.dmEnabled;

  const panel = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text("### DM de boas-vindas"),
          text("-# Mensagem privada enviada para quem acabou de entrar."),
          text(`-# Estado: \`${stateOf(enabled)}\``)
        )
        .setButtonAccessory(
          button("port_toggle:dm", enabled ? "Desativar" : "Ativar", {
            style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
          })
        )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text(`**Aparência da mensagem**\n-# Veja como está agora. Para mudar, abra o editor.\n${appearanceSummary("dm", config)}`)
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(editSection("dm"), previewSection("dm"))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(button("port_test:dm", "Enviar teste para mim"))
    );

  const notes = new ContainerBuilder().addTextDisplayComponents(
    text("### Antes de ativar"),
    text(
      [
        "• Membros com a DM fechada para o servidor não recebem a mensagem, e isso não gera erro.",
        "• O rodapé padrão informa de qual servidor a DM veio. Se você mudar o rodapé, lembre de manter essa informação.",
        "• Bots não recebem DM.",
      ].join("\n")
    )
  );

  notes.addSeparatorComponents(new SeparatorBuilder()).addSectionComponents(variablesSection("dm"));
  addBackButton(notes, "port_back");

  return [tabHeader("DM de boas-vindas", "DM de boas-vindas"), panel, notes];
}

// ---------- Cargos de bots ----------

function buildBotRolesPanel(guild, config) {
  const roles = config.botAutoRoles.filter((id) => guild.roles.cache.has(id));

  const select = new RoleSelectMenuBuilder()
    .setCustomId("port_botroles")
    .setPlaceholder("Selecione até 5 cargos")
    .setMinValues(0)
    .setMaxValues(5);
  if (roles.length) select.setDefaultRoles(roles);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("### Cargos de bots"),
      text("-# Cargos entregues automaticamente só para bots que entram no servidor."),
      text(`-# Atuais: ${roles.length ? roles.map((r) => `<@&${r}>`).join(", ") : "`Nenhum`"}`)
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(select))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("-# Os cargos de membros continuam em Autoroles. O cargo do bot precisa estar acima dos escolhidos.")
    );
  addBackButton(container, "port_back");

  return [tabHeader("Cargos de bots", "Cargos de bots"), container];
}

// ---------- Filtro de contas novas ----------

function buildFilterPanel(guild, config) {
  const enabled = config.accountFilterEnabled;

  const panel = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text("### Filtro de contas novas"),
          text("-# Expulsa quem entra com a conta criada há menos tempo que o mínimo."),
          text(`-# Estado: \`${stateOf(enabled)}\` · Mínimo: \`${config.accountMinAgeDays} dia(s)\``)
        )
        .setButtonAccessory(
          button("port_toggle:filter", enabled ? "Desativar" : "Ativar", {
            style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
          })
        )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(button("port_age", "Definir idade mínima"))
    );

  const notes = new ContainerBuilder().addTextDisplayComponents(
    text(
      [
        "### Como funciona",
        "-# O membro recebe uma DM e é expulso; pode voltar quando a conta atingir a idade mínima.",
        "-# O bot precisa de Expulsar Membros e de um cargo acima dos membros.",
      ].join("\n")
    )
  );
  addBackButton(notes, "port_back");

  return [tabHeader("Filtro de contas novas", "Filtro de contas novas"), panel, notes];
}

module.exports = {
  buildPortariaPanel,
  buildGreetingPanel,
  buildDmPanel,
  buildBotRolesPanel,
  buildFilterPanel,
  buildVariablesPanel,
};
