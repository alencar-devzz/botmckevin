const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require("discord.js");
const { crumbLine } = require("./breadcrumb");
const { addCollapsible } = require("../utils/collapsible");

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

// Grupos (Collapsibles) da 1ª tela. Cada opção é [nome, descrição, "grupo:sistema"]; a chave é a mesma da busca
// e é aberta por openSystem (handlers/selectHandlers.js), com a mesma checagem de acesso.
const GRUPOS = [
  {
    id: "gestao",
    label: "Gestão",
    description: "Bot, registros, segurança e atendimento",
    sistemas: [
      ["Aparência e prefixo", "Avatar, banner, prefixo, nome e status do bot", "main:aparencia"],
      ["Logs e registros", "Mensagens, banimentos, calls, canais e cargos", "geral:logs"],
      ["Sistema de proteção", "Anti-raid, pânico e histórico de incidentes", "moderacao:protecao"],
      ["Tickets", "Painel, textos, imagens e cargos dos tickets", "moderacao:tickets"],
      ["Gerenciamento de cargos", "Quem gerencia quais cargos e o painel do groles", "moderacao:cargos"],
    ],
  },
  {
    id: "servidor",
    label: "Servidor",
    description: "Entrada, convites e cargos automáticos",
    sistemas: [
      ["Portaria", "Boas-vindas, saídas, DM e filtro de contas", "geral:portaria"],
      ["Autoroles", "Cargos automáticos para quem entra", "geral:autoroles"],
      ["Convites", "Recompensas por convite e detecção de fake", "geral:convites"],
      ["Cargos por perfil", "Cargos por bio, status e pronomes", "self:bio_panel"],
      ["Cargos por tag", "Cargo para quem usa a tag do servidor", "self:tag_panel"],
    ],
  },
  {
    id: "comunidade",
    label: "Comunidade",
    description: "Interações e diversão",
    sistemas: [
      ["Redes sociais", "Fotos e vídeos com curtidas e comentários", "comunidade:posts"],
      ["Gerenciador de calls", "Painel para gerenciar as calls", "comunidade:calls"],
      ["Sorteios", "Crie, publique e acompanhe sorteios", "outros:sorteios"],
      ["Comando spotify", "Card da música, botões e letra", "comunidade:spotify"],
      ["Bump reminder", "Lembrete de bump e agradecimento", "moderacao:bump"],
    ],
  },
  {
    id: "ferramentas",
    label: "Ferramentas",
    description: "Mensagens, calls e comandos úteis",
    sistemas: [
      ["Criador de mensagens", "Monte e publique mensagens personalizadas", "outros:msg"],
      ["Presença em call", "Bot na call e status do canal de voz", "outros:presencaCall"],
      ["Canal de ausentes", "Canal de voz AFK, isentos e tempo", "comunidade:ausentes"],
      ["Comando cl", "Apaga mensagens de quem digita cl", "comunidade:cl"],
      ["Comando nnuke", "Recria o canal do zero", "moderacao:nuke"],
    ],
  },
];

// Um Collapsible por grupo: título com a contagem e o select dos sistemas
function addGroups(container) {
  return addCollapsible(
    container,
    GRUPOS.map((grupo) => ({
      label: grupo.label,
      description: grupo.description,
      components: [
        text(`**${grupo.label}** · ${grupo.sistemas.length} sistemas`),
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`main_sys:${grupo.id}`)
            .setPlaceholder("Escolha um sistema")
            .addOptions(grupo.sistemas.map(([label, description, value]) => ({ label, description, value })))
        ),
      ],
    }))
  );
}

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

  // Grupos de sistemas, separados das três opções acima
  container.addSeparatorComponents(new SeparatorBuilder());
  addGroups(container);

  return [withOverflowMenu(container, MAIN_OVERFLOW_MENU), buildSearchButtonRow()];
}

// Seção com o texto à esquerda e um botão cinza à direita
function option(content, customId, { emoji, label }) {
  const button = new ButtonBuilder().setCustomId(customId).setStyle(ButtonStyle.Secondary);
  if (emoji) button.setEmoji(emoji);
  if (label) button.setLabel(label);
  return new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(button);
}

module.exports = { GRUPOS, buildMainMenu, buildSearchButton, buildSearchButtonRow, SISTEMAS, OUTROS_SISTEMAS, MENU_EMOJI, SEARCH_EMOJI };
