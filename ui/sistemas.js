const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { SISTEMAS } = require("./mainMenu");

// Painel da categoria "Sistemas" do /menu.
// Lista os três sistemas principais (Aparência, Comunidade, Moderação)
// no mesmo estilo das demais categorias (categoryPanel.js).

const EMOJI = {
  home: { name: "home", id: "1576686016629051475" },
  open: { name: "settings2", id: "1579714999436185761" },
};

// Emojis de estado: ON se algum sistema da categoria estiver ativo, OFF se nenhum estiver
const ON_EMOJI = "<:on4:1580406721161990255>";
const OFF_EMOJI = "<:off4:1580406767647457391>";

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));

// states = { aparencia: true, geral: false, ... } (utils/categoryStatus.js). Sem ele, tudo aparece como OFF.
function buildSistemasPanel(states = {}) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("## Sistemas"),
      text("-# Configurações gerais do bot: aparência, geral, comunidade, moderação, self e outros.")
    )
    .addSeparatorComponents(new SeparatorBuilder());

  for (const option of SISTEMAS) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`${states[option.value] ? ON_EMOJI : OFF_EMOJI} **${option.label}**\n-# ${option.description}`))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`cat:sistemas:open:${option.value}`)
            .setEmoji(EMOJI.open)
            .setStyle(ButtonStyle.Secondary)
        )
    );
  }

  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("back_main").setEmoji(EMOJI.home).setStyle(ButtonStyle.Secondary)
  );

  return [container, nav];
}

module.exports = { buildSistemasPanel };
