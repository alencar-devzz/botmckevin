const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

// Painel da categoria "Outros" do /menu.
// Usa o mesmo estilo das categorias Comunidade e Moderação (categoryPanel.js),
// mas com grupo fixo "outros" e lista própria de sistemas.

const EMOJI = {
  home: { name: "home", id: "1576686016629051475" },
  categories: { name: "left2", id: "1576686022643814480" },
  open: { name: "settings2", id: "1579714999436185761" },
};

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));

// Opções visíveis no painel Outros
const OUTROS_OPCOES = [
  {
    label: "Criador de mensagens",
    description: "Monte, revise e publique mensagens personalizadas.",
    value: "msg",
  },
  {
    label: "Presença em call",
    description: "Mantenha o bot em uma call e alterne o status do canal de voz.",
    value: "presencaCall",
  },
  {
    label: "Sorteios",
    description: "Crie, publique e acompanhe sorteios do servidor.",
    value: "sorteios",
  },
].sort((a, b) => a.label.localeCompare(b.label, "pt-BR")); // ordem alfabética: sistema novo entra no lugar certo sozinho

function buildOutrosPanel() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("## Outros"),
      text("-# Ferramentas e utilitários adicionais do bot.")
    )
    .addSeparatorComponents(new SeparatorBuilder());

  for (const option of OUTROS_OPCOES) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${option.label}**\n-# ${option.description}`))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`cat:outros:open:${option.value}`)
            .setEmoji(EMOJI.open)
            .setStyle(ButtonStyle.Secondary)
        )
    );
  }

  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("back_main").setEmoji(EMOJI.home).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("back_sistemas").setEmoji(EMOJI.categories).setStyle(ButtonStyle.Secondary)
  );

  return [container, nav];
}

module.exports = { buildOutrosPanel, OUTROS_OPCOES };
