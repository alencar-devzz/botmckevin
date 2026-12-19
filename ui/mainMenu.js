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

// Menu de três pontos (Overflow Menu, tipo 25): fica na mesma linha de Funções e Outros. O discord.js 14 ainda não tem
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

function withOverflowMenu(container, menu) {
  const toJSON = container.toJSON.bind(container);
  container.toJSON = (...args) => {
    const json = toJSON(...args);
    for (const row of json.components ?? []) {
      if (row.type !== 1) continue;
      row.components = row.components.map((c) => (c.custom_id === OVERFLOW_SLOT ? menu : c));
    }
    return json;
  };
  return container;
}

const MENU_EMOJI = "<:menu:1576686151576588458>";
const SEARCH_EMOJI = { name: "search", id: "1576686122501808438" };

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

// Painel principal (aberto pelo /menu): container compacto + 2 botões (Sistemas / Outros) + botão Buscar.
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

  // Dois botões: Sistemas (todo o /menu) e Outros (Criador de mensagens etc.)
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("main_btn:sistemas")
        .setLabel("Funções")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("main_btn:outros")
        .setLabel("Outros")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(OVERFLOW_SLOT).setLabel("-").setStyle(ButtonStyle.Secondary)
    )
  );

  return [withOverflowMenu(container, MAIN_OVERFLOW_MENU), buildSearchButtonRow()];
}

module.exports = { buildMainMenu, buildSearchButton, buildSearchButtonRow, SISTEMAS, OUTROS_SISTEMAS, MENU_EMOJI, SEARCH_EMOJI };
