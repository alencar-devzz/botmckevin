const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { buildSearchButton, SISTEMAS } = require("./mainMenu");

// Painel da categoria "Sistemas" do /menu.
// Lista os três sistemas principais (Aparência, Comunidade, Moderação)
// no mesmo estilo das demais categorias (categoryPanel.js).

const EMOJI = {
  back: { name: "return", id: "1576686097830781123" },
  open: { name: "settings2", id: "1579714999436185761" },
};

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));

function buildSistemasPanel() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("## Sistemas"),
      text("-# Configurações gerais do bot: aparência, comunidade, moderação e self.")
    )
    .addSeparatorComponents(new SeparatorBuilder());

  for (const option of SISTEMAS) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${option.label}**\n-# ${option.description}`))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`cat:sistemas:open:${option.value}`)
            .setEmoji(EMOJI.open)
            .setStyle(ButtonStyle.Secondary)
        )
    );
  }

  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("back_main").setEmoji(EMOJI.back).setStyle(ButtonStyle.Secondary),
    buildSearchButton()
  );

  return [container, nav];
}

module.exports = { buildSistemasPanel };
