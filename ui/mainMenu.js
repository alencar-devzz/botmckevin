const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { crumbLine } = require("./breadcrumb");

// Menu de três pontos (Overflow Menu, tipo 25): é o botão à direita da terceira seção. O discord.js 14 ainda não tem
// builder para ele; um botão de reserva entra no lugar e vira o menu na hora de gerar o JSON (como no ui/ticket.js).
// O item (tipo 26) chega como clique de botão (events/overflowMenuCompat.js) com o custom_id abaixo.
const OVERFLOW_SLOT = "main_overflow_slot";
const MAIN_OVERFLOW_MENU = {
  type: 25,
  groups: [
    {
      components: [
        {
          type: 26,
          custom_id: "main_btn:acesso",
          label: "Acesso aos sistemas",
          description: "Quem pode configurar os sistemas do /menu.",
          style: 1,
        },
        {
          type: 26,
          custom_id: "main_btn:comandos",
          label: "Comandos do bot",
          description: "Abre a central de ajuda com todos os comandos.",
          style: 1,
        },
      ],
    },
  ],
};

// Troca o botão de reserva pelo Overflow Menu depois que o builder já validou o container
function withOverflowMenu(container, menu) {
  const toJSON = container.toJSON.bind(container);
  container.toJSON = (...args) => {
    const json = toJSON(...args);
    for (const item of json.components ?? []) {
      if (item.accessory?.custom_id === OVERFLOW_SLOT) item.accessory = menu;
    }
    return json;
  };
  return container;
}

const MENU_EMOJI = "<:app:1584704062517940375>";
const SETTINGS_EMOJI = { name: "settings", id: "1584707394238156831" };
const INFO_EMOJI = { name: "info", id: "1584788636761722993" };
const SEARCH_EMOJI = { name: "search", id: "1584703724503306360" };

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const code = (value) => "`" + String(value ?? "—").replaceAll("`", "'") + "`";
const unix = (ms) => Math.floor(ms / 1000);

// Lista única de sistemas: alimenta a busca do menu.
// Para adicionar um sistema novo, inclua aqui (e trate o value em handlers/selectHandlers.js).
const SISTEMAS = [
  {
    label: "Aparência e prefixo",
    description: "Avatar, banner, prefixo, nome e status do bot.",
    value: "aparencia",
  },
  {
    label: "Geral",
    description: "Logs e registros, portaria, autoroles e convites.",
    value: "geral",
  },
  {
    label: "Comunidade",
    description: "Configurações da comunidade e interações.",
    value: "comunidade",
  },
  {
    label: "Moderação",
    description: "Tickets e outras ferramentas de moderação.",
    value: "moderacao",
  },
  {
    label: "Selfing",
    description: "Verificação de bio, status e pronomes com cargos automáticos.",
    value: "self",
  },
  {
    label: "Outros",
    description: "Criador de mensagens, presença em call, sorteios e outras ferramentas.",
    value: "outros",
  },
];

// Lista de sistemas da categoria "Outros"
const OUTROS_SISTEMAS = [
  {
    label: "Criador de mensagens",
    description: "Monte, revise e publique mensagens personalizadas.",
    value: "msg",
  },
];

// Botão "Buscar" (fica FORA do container). Abre o modal de busca de sistemas.
function buildSearchButton() {
  return new ButtonBuilder()
    .setCustomId("menu_search")
    .setEmoji(SEARCH_EMOJI)
    .setStyle(ButtonStyle.Secondary);
}

function buildSearchButtonRow() {
  return new ActionRowBuilder().addComponents(buildSearchButton());
}

// Painel principal (aberto pelo /menu): cabeçalho, opções com botão à direita e o botão Buscar.
// guild/client/prefix são opcionais: sem eles o menu aparece sem a parte de informações.
function buildMainMenu({ guild, client, prefix } = {}) {
  // Miniatura: ícone do servidor -> avatar do bot -> nenhuma (nunca a logo padrão do Discord)
  const icon =
    guild?.iconURL({ extension: "png", size: 256 }) ??
    client?.user?.displayAvatarURL({ extension: "png", size: 256 }) ??
    null;

  const lines = [
    `## ${MENU_EMOJI} Menu de configurações\n${crumbLine([])}`,
    guild
      ? `-# Painel de controle do bot`
      : "-# Painel de controle do bot.",
  ];

  if (client?.user) {
    const info = [`**Bot:** ${code(client.user.username)} · **Prefixo:** ${code(prefix ?? "n!")}`];
    const ping = client.ws?.ping;
    if (Number.isFinite(ping) && ping >= 0) info.push(`**Latência:** ${code(`${Math.round(ping)}ms`)}`);
    if (client.readyTimestamp) info.push(`**Online desde:** <t:${unix(client.readyTimestamp)}:R>`);
    lines.push(`-# ${info.join(" · ")}`);
  }

  const container = new ContainerBuilder();
  if (icon) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(...lines.map(text))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(icon))
    );
  } else {
    container.addTextDisplayComponents(...lines.map(text));
  }

  container.addSeparatorComponents(new SeparatorBuilder());

  // Texto à esquerda e botão à direita (uma seção por opção)
  container.addSectionComponents(
    option("**Funções**\n-# Todos os sistemas do bot.", "main_btn:sistemas", { emoji: SETTINGS_EMOJI }),
    option("**Outros**\n-# Criador de mensagens e outras ferramentas.", "main_btn:outros", { emoji: INFO_EMOJI }),
    option("**Mais opções**\n-# Acesso aos sistemas e comandos do bot.", OVERFLOW_SLOT, { label: "-" })
  );

  return [withOverflowMenu(container, MAIN_OVERFLOW_MENU), buildSearchButtonRow()];
}

// Seção com o texto à esquerda e um botão cinza à direita
function option(content, customId, { emoji, label }) {
  const button = new ButtonBuilder().setCustomId(customId).setStyle(ButtonStyle.Secondary);
  if (emoji) button.setEmoji(emoji);
  if (label) button.setLabel(label);
  return new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(button);
}

module.exports = { buildMainMenu, buildSearchButton, buildSearchButtonRow, SISTEMAS, OUTROS_SISTEMAS, MENU_EMOJI, SEARCH_EMOJI };
