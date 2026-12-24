const { addCollapsible } = require("../utils/collapsible");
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
const { formatDelay } = require("../utils/portariaSettings");
const { greetingChannelIds } = require("../utils/portaria");

// ---------------------------------------------------------------------------
// PORTARIA (/menu > Comunidade > Portaria)
//
// Visual: cada tela tem um cabeçalho com o título, o caminho (Painel › ...), o liga/desliga no canto e o
// seletor "Escolha o que configurar" logo abaixo. Cada assunto fica no seu container, com o título em
// destaque, a descrição em cinza e o botão à direita. Na linha de baixo, fora dos containers, ficam os
// ícone de navegação: voltar.
//
// O caminho "Painel › Comunidade › Portaria" é montado sozinho por ui/breadcrumb.js a partir do título.
// ---------------------------------------------------------------------------

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const box = () => new ContainerBuilder();
const sep = () => new SeparatorBuilder();
const inRow = (...components) => new ActionRowBuilder().addComponents(...components);

const EMOJI = {
  on: { name: "on", id: "1584704369755033760" },
  off: { name: "off", id: "1584704367964192848" },
  more: { name: "more", id: "1584706072973938729" },
  right: { name: "next", id: "1585394387024617646" },
  back: { name: "return", id: "1585448038199988317" },
  search: { name: "search", id: "1584703724503306360" },
  reload: { name: "reload", id: "1584704506061656104" },
};

const iconButton = (customId, emoji, { style = ButtonStyle.Secondary, disabled = false } = {}) =>
  new ButtonBuilder().setCustomId(customId).setEmoji({ ...emoji }).setStyle(style).setDisabled(disabled);

const labelButton = (customId, label, { style = ButtonStyle.Secondary, disabled = false } = {}) =>
  new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);

// Linha: texto à esquerda e botão à direita
const row = (lines, accessory) =>
  new SectionBuilder().addTextDisplayComponents(text(lines.join("\n"))).setButtonAccessory(accessory);

// Ícone de estado (emojis do próprio bot): ligado e funcionando = on4 · desligado ou sem canal = off4
const dot = (on, ready = true) => (on && ready ? `<:${EMOJI.on.name}:${EMOJI.on.id}>` : `<:${EMOJI.off.name}:${EMOJI.off.id}>`);

const where = (ids) => (ids.length ? ids.map((id) => `<#${id}>`).join(" ") : "*não definidos*");
const whereOne = (id) => (id ? `<#${id}>` : "*não definido*");

// ---------- seletor e navegação ----------

// Opções do seletor principal (value = aba)
const TABS = [
  { value: "main", label: "Visão geral", description: "Estado da portaria" },
  { value: "bots", label: "Bots", description: "Bloqueio de aplicações" },
  { value: "filter", label: "Membros", description: "Contas novas" },
  { value: "welcome", label: "Boas-vindas", description: "Entrada de membros" },
  { value: "leave", label: "Saída", description: "Saída de membros" },
  { value: "dm", label: "DM de boas-vindas", description: "Mensagem privada para quem entrou" },
];

// Cabeçalho: título + caminho (o caminho entra sozinho), o liga/desliga no canto e o seletor
//   title: "Portaria", "Boas-vindas"... · current: aba aberta · toggle: { id, on } (opcional)
function header(title, current, toggle) {
  const head = box();
  const titleText = text(`## ${title}`);
  if (toggle) {
    head.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(titleText).setButtonAccessory(iconButton(toggle.id, toggle.on ? EMOJI.on : EMOJI.off))
    );
  } else {
    head.addTextDisplayComponents(titleText);
  }
  head.addSeparatorComponents(sep());
  head.addActionRowComponents(
    inRow(
      new StringSelectMenuBuilder()
        .setCustomId("port_menu")
        .setPlaceholder("Escolha o que configurar")
        .addOptions(TABS.map((tab) => ({ ...tab, default: tab.value === current })))
    )
  );
  return head;
}

// Linha de baixo (fora dos containers): só o voltar.
// Na Visão geral volta para a aba da categoria Geral (onde a Portaria fica); nas outras abas volta para a Visão geral.
function navRow(current) {
  return inRow(labelButton(current === "main" ? "back_geral" : "port_back", "Voltar"));
}

function channelSelect(customId, placeholder, guild, channelIds, max = 1) {
  const select = new ChannelSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(max);
  const known = channelIds.filter((id) => guild.channels.cache.has(id));
  if (known.length) select.setDefaultChannels(...known);
  return inRow(select);
}

// Linha que abre o editor da mensagem (a tela do editor abre direto, com o seletor, as setas e a prévia)
const editSection = (kind) =>
  row(["**Conteúdo da mensagem**", "-# Texto, imagem, layout e botões."], labelButton(`port_edopen:${kind}`, "Abrir editor", { style: ButtonStyle.Primary }));

const delaySection = (kind, seconds) =>
  row([`**Auto-apagar** · ${formatDelay(seconds)}`, "-# Remove a mensagem após o tempo definido."], labelButton(`port_delay:${kind}`, "Definir"));

const testSection = (kind, text_, disabled) =>
  row(["**Prévia no canal**", `-# ${text_}`], labelButton(`port_test:${kind}`, "Testar", { disabled }));

const KIND_TITLES = { welcome: "Boas-vindas", leave: "Saídas", dm: "DM de boas-vindas" };

// Tela das variáveis (a embed é atualizada ao clicar no botão; "Voltar" volta para a aba)
function buildVariablesPanel(kind, part) {
  const top = new ContainerBuilder().addTextDisplayComponents(
    text("## Variáveis"),
    text(`-# Use no título, na mensagem e no rodapé de **${KIND_TITLES[kind] ?? "Portaria"}**. São trocadas automaticamente.`)
  );

  const list = addCollapsible(new ContainerBuilder(), [
    {
      label: "Variáveis",
      description: "Dados de quem entrou ou saiu.",
      expanded: true,
      components: [text(VARIABLES.map(([key, desc]) => `\`${key}\` · ${desc}`).join("\n"))],
    },
  ]);
  addBackButton(list, part ? `port_vback:${kind}:${part}` : `port_vback:${kind}`);

  return [top, list];
}


// ---------- Visão geral ----------

function buildPortariaPanel(guild, config) {
  const enabled = config.portariaEnabled !== false;
  const welcomeIds = greetingChannelIds("welcome", config);
  const leaveIds = greetingChannelIds("leave", config);
  const welcomeOn = Boolean(config.welcomeEnabled) && welcomeIds.length > 0;
  const leaveOn = Boolean(config.leaveEnabled) && leaveIds.length > 0;
  const active = Number(welcomeOn) + Number(leaveOn);

  // Linha de cada mensagem: ícone ligado só quando está ativada e com canal
  const messageRow = (name, noun, enabledFlag, ids, ready) =>
    row(
      [
        `${dot(enabledFlag, ready)} **${name}**`,
        `-# ${
          !enabledFlag
            ? `Mensagem de ${noun} desativada.`
            : !ids.length
              ? `Mensagem de ${noun} ativada, mas sem canal definido.`
              : `Mensagem de ${noun} ativa em ${ids.map((id) => `<#${id}>`).join(" ")}.`
        }`,
      ],
      iconButton(`port_open:${name === "Saída" ? "leave" : "welcome"}`, EMOJI.right)
    );

  // Como nas imagens, sem toggle no topo; ele só aparece se a portaria inteira estiver desligada (para religar)
  const head = header("Portaria", "main", enabled ? undefined : { id: "port_toggle:all", on: false });

  const modules = box().addTextDisplayComponents(
    text(
      [
        `**${active}/2 módulos ativos**${enabled ? "" : " · portaria desligada"}`,
        "-# Mensagens automáticas de entrada e saída do servidor.",
      ].join("\n")
    )
  );

  const messages = box()
    .addTextDisplayComponents(text("### Mensagens da portaria\n-# Cada tipo tem seu próprio canal, editor e prévia."))
    .addSeparatorComponents(sep())
    .addSectionComponents(
      messageRow("Boas-vindas", "entrada", Boolean(config.welcomeEnabled), welcomeIds, welcomeOn),
      messageRow("Saída", "saída", Boolean(config.leaveEnabled), leaveIds, leaveOn)
    );

  const how = addCollapsible(box(), [
    { label: "Como funciona", components: [text("-# Boas-vindas pode enviar a mesma mensagem em até dois canais.")] },
  ]);

  return [head, modules, messages, how, navRow("main")];
}

// ---------- Boas-vindas / Saída ----------

const KINDS = {
  welcome: {
    title: "Boas-vindas",
    channelTitle: "Canais de recepção",
    channelHint: "Selecione um ou dois canais. A mensagem será replicada nos canais selecionados.",
    placeholder: "Boas-vindas (selecione até 2 canais)...",
    max: 2,
    how: "A mesma mensagem é enviada em até dois canais quando alguém entra.",
    test: "Envia uma mensagem de teste sem alterar a configuração.",
  },
  leave: {
    title: "Saída",
    channelTitle: "Canal de saída",
    channelHint: "Escolha onde a mensagem de saída será publicada.",
    placeholder: "Saídas (limpe para remover)...",
    max: 1,
    how: "A mensagem é enviada quando alguém sai, é expulso ou banido (bots não geram).",
    test: "Envia uma mensagem de teste sem alterar a configuração.",
  },
};

function buildGreetingPanel(guild, config, kind) {
  const info = KINDS[kind];
  const isWelcome = kind === "welcome";
  const enabled = isWelcome ? config.welcomeEnabled : config.leaveEnabled;
  const ids = greetingChannelIds(kind, config);
  const delay = isWelcome ? config.welcomeDeleteAfter : config.leaveDeleteAfter;

  const head = header(info.title, kind, { id: `port_toggle:${kind}`, on: Boolean(enabled) });
  head.addTextDisplayComponents(
    text(
      [
        `**${isWelcome ? "Canais" : "Canal"}** · ${isWelcome ? where(ids) : whereOne(ids[0])}`,
        `**Auto-apagar** · ${formatDelay(delay)}`,
        `-# ${info.how}`,
      ].join("\n")
    )
  );

  const channels = box()
    .addTextDisplayComponents(text(`### ${info.channelTitle}\n-# ${info.channelHint}`))
    .addSeparatorComponents(sep())
    .addActionRowComponents(channelSelect(`port_channel:${kind}`, info.placeholder, guild, ids, info.max));

  const content = box()
    .addSectionComponents(editSection(kind), delaySection(kind, delay), testSection(kind, info.test, ids.length === 0));

  return [head, channels, content, navRow(kind)];
}

// ---------- DM de boas-vindas ----------

function buildDmPanel(guild, config) {
  const enabled = config.dmEnabled;

  const head = header("DM de boas-vindas", "dm", { id: "port_toggle:dm", on: Boolean(enabled) });
  head.addTextDisplayComponents(
    text(
      [
        `**Estado** · ${enabled ? "ativa" : "desativada"}`,
        "-# Mensagem privada enviada para quem acabou de entrar.",
      ].join("\n")
    )
  );

  const content = box().addSectionComponents(
    editSection("dm"),
    testSection("dm", "Envia a DM de teste para você, sem alterar a configuração.", false)
  );

  const notes = addCollapsible(box(), [
    {
      label: "Antes de ativar",
      components: [
        text(
          [
            "-# Membros com a DM fechada para o servidor não recebem a mensagem, e isso não gera erro.",
            "-# O rodapé padrão informa de qual servidor a DM veio. Se você mudar o rodapé, lembre de manter essa informação.",
            "-# Bots não recebem DM.",
          ].join("\n")
        ),
      ],
    },
  ]);

  return [head, content, notes, navRow("dm")];
}

// ---------- Bots ----------

function buildBotRolesPanel(guild, config) {
  const enabled = Boolean(config.botGuardEnabled);
  const roles = config.botAutoRoles.filter((id) => guild.roles.cache.has(id));

  const head = header("Portaria", "bots");

  const guard = box()
    .addSectionComponents(
      row(
        [`${dot(enabled)} **Proteção contra bots**`, "-# Expulsa imediatamente aplicações adicionadas ao servidor."],
        iconButton("port_toggle:botguard", enabled ? EMOJI.on : EMOJI.off)
      )
    )
    .addTextDisplayComponents(text(`**Canal de alertas** · ${whereOne(config.botGuardAlertChannel)}`))
    .addActionRowComponents(
      channelSelect("port_alertch:botguard", "Alertas anti-bot (limpe para remover)...", guild, config.botGuardAlertChannel ? [config.botGuardAlertChannel] : [])
    );

  const select = new RoleSelectMenuBuilder()
    .setCustomId("port_botroles")
    .setPlaceholder("Selecione até 5 cargos")
    .setMinValues(0)
    .setMaxValues(5);
  if (roles.length) select.setDefaultRoles(...roles);

  const rolesBox = box()
    .addTextDisplayComponents(
      text(
        [
          "### Cargos de bots",
          "-# Cargos entregues automaticamente só para bots que entram no servidor. Não valem com a proteção ligada (o bot é expulso antes).",
          `-# Atuais: ${roles.length ? roles.map((r) => `<@&${r}>`).join(", ") : "`Nenhum`"}`,
        ].join("\n")
      )
    )
    .addActionRowComponents(inRow(select))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text("-# Os cargos de membros continuam em Autoroles. O cargo do bot precisa estar acima dos escolhidos."));

  return [head, guard, rolesBox, navRow("bots")];
}

// ---------- Membros (filtro de contas novas) ----------

const AGE_CHOICES = [1, 3, 7, 14, 30];
const ACTIONS = {
  kick: { label: "Expulsar", description: "Remove o membro do servidor", short: "expulsão" },
  ban30: { label: "Banir por 30 minutos", description: "Bloqueio temporário de entrada", short: "banimento de 30 minutos" },
};

function buildFilterPanel(guild, config) {
  const enabled = Boolean(config.accountFilterEnabled);
  const action = ACTIONS[config.accountFilterAction] ? config.accountFilterAction : "kick";
  const days = config.accountMinAgeDays || 7;

  const head = header("Portaria", "filter");

  // "Desligado" + os prazos prontos (e o prazo atual, se for um valor antigo fora da lista)
  const ages = [...new Set([...AGE_CHOICES, days])].sort((a, b) => a - b);
  const ageSelect = new StringSelectMenuBuilder()
    .setCustomId("port_age")
    .setPlaceholder("Idade mínima da conta...")
    .addOptions(
      { label: "Desligado", value: "off", default: !enabled },
      ...ages.map((n) => ({ label: `${n} ${n === 1 ? "dia" : "dias"}`, value: String(n), default: enabled && n === days }))
    );

  const actionSelect = new StringSelectMenuBuilder()
    .setCustomId("port_action")
    .setPlaceholder("Ação para contas bloqueadas")
    .addOptions(
      Object.entries(ACTIONS).map(([value, a]) => ({ label: a.label, description: a.description, value, default: value === action }))
    );

  const filter = box()
    .addSectionComponents(
      row(
        [
          `${dot(enabled)} **Filtro de membros** · ${enabled ? `${days} ${days === 1 ? "dia" : "dias"}` : "desligado"}`,
          `-# Contas abaixo da idade mínima recebem: ${ACTIONS[action].short}.`,
        ],
        iconButton("port_toggle:filter", enabled ? EMOJI.on : EMOJI.off)
      )
    )
    .addActionRowComponents(inRow(ageSelect))
    .addActionRowComponents(inRow(actionSelect))
    .addTextDisplayComponents(text(`**Canal de alertas** · ${whereOne(config.accountAlertChannel)}`))
    .addActionRowComponents(
      channelSelect("port_alertch:filter", "Alertas anti-fake (limpe para remover)...", guild, config.accountAlertChannel ? [config.accountAlertChannel] : [])
    );

  return [head, filter, navRow("filter")];
}

module.exports = {
  buildPortariaPanel,
  buildGreetingPanel,
  buildDmPanel,
  buildBotRolesPanel,
  buildFilterPanel,
  buildVariablesPanel,
  TABS,
};
