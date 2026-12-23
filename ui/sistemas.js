const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { SISTEMAS, buildSearchButton } = require("./mainMenu");

// Painel da categoria "Sistemas" do /menu.
// Lista os três sistemas principais (Aparência, Comunidade, Moderação)
// no mesmo estilo das demais categorias (categoryPanel.js).

const EMOJI = {
  home: { name: "home", id: "1584702565201739899" },
  open: { name: "info", id: "1584788636761722993" },
};

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));

function buildSistemasPanel() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("## Sistemas"),
      text("-# Configurações gerais do bot.\n-# Aparência, geral, comunidade, moderação, self e outros.")
    )
    .addSeparatorComponents(new SeparatorBuilder());

  // Todas as categorias dentro de um menu expansível (Collapsible, tipo 24). O discord.js 14 ainda não tem builder
  // para ele: o JSON entra no fim do container (mesmo método de ui/ticket.js). Abrir e fechar é feito só no cliente.
  // Docs: https://docs.discord.com/developers/components/reference#collapsible
  const sections = SISTEMAS.map((option) =>
    new SectionBuilder()
      .addTextDisplayComponents(text(`**${option.label}**\n${option.description}`))
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId(`cat:sistemas:open:${option.value}`)
          .setEmoji(EMOJI.open)
          .setStyle(ButtonStyle.Secondary)
      )
      .toJSON()
  );
  const items = [
    {
      label: "Categorias",
      description: SISTEMAS.map((o) => o.label).join(", ").slice(0, 100),
      expanded: true,
      components: sections,
    },
  ];
  const toJSON = container.toJSON.bind(container);
  container.toJSON = (...args) => {
    const json = toJSON(...args);
    json.components = [...(json.components ?? []), { type: 24, items }];
    return json;
  };

  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("back_main").setEmoji(EMOJI.home).setStyle(ButtonStyle.Secondary),
    buildSearchButton()
  );

  return [container, nav];
}

module.exports = { buildSistemasPanel };
