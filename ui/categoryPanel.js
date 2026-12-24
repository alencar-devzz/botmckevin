const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

// Telas das categorias do /menu (Comunidade, Moderação): lista paginada de sistemas.
// Cada sistema tem um botão de engrenagem que abre a configuração dele.
// Embaixo do container, uma fileira: [Home] [← categorias] [anterior] [página] [próxima].
// Home leva ao menu principal (onde fica o botão Funções); a seta leva à aba de categorias (Sistemas).
const PAGE_SIZE = 6;

const EMOJI = {
  home: { name: "home", id: "1584702565201739899" },
  categories: { name: "return1", id: "1585448038199988317" },
  prev: { name: "return1", id: "1585448038199988317" },
  next: { name: "next", id: "1585394387024617646" },
  open: { name: "info", id: "1584788636761722993" },
};

// Emojis de estado ao lado do nome de cada sistema (ON = ligado, OFF = desligado)
const ON_EMOJI = "<:on:1584704369755033760>";
const OFF_EMOJI = "<:off:1584704367964192848>";

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));

const pageCount = (options) => Math.max(1, Math.ceil(options.length / PAGE_SIZE));
const clampPage = (page, options) => Math.min(Math.max(Number(page) || 0, 0), pageCount(options) - 1);

// group = "comunidade" | "moderacao" (vai nos ids dos botões: cat:<group>:<ação>:<valor>)
// states = { <value do sistema>: true | false } (utils/categoryStatus.js). Sistema sem entrada em states
// (não tem liga/desliga) aparece sem emoji.
function buildCategoryPanel({ group, title, description, options, page = 0, states = {} }) {
  const current = clampPage(page, options);
  const pages = pageCount(options);
  const slice = options.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(text(title), text(`-# ${description}`))
    .addSeparatorComponents(new SeparatorBuilder());

  if (!slice.length) {
    container.addTextDisplayComponents(text("-# Nenhum sistema nesta categoria ainda."));
  }

  for (const option of slice) {
    const state = states[option.value];
    const mark = state === undefined ? "" : `${state ? ON_EMOJI : OFF_EMOJI} `;
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`${mark}**${option.label}**\n${option.description}`))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`cat:${group}:open:${option.value}`)
            .setEmoji(EMOJI.open)
            .setStyle(ButtonStyle.Secondary)
        )
    );
  }

  // Tudo numa fileira só (máximo de 5 botões): Home, categorias, anterior, página, próxima
  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("back_main").setEmoji(EMOJI.home).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("back_sistemas").setEmoji(EMOJI.categories).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`cat:${group}:prev:${current - 1}`)
      .setEmoji(EMOJI.prev)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(current <= 0),
    new ButtonBuilder()
      .setCustomId(`cat:${group}:idx`)
      .setLabel(`${current + 1}/${pages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`cat:${group}:next:${current + 1}`)
      .setEmoji(EMOJI.next)
      .setLabel("Próximo")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(current >= pages - 1)
  );

  return [container, nav];
}

module.exports = { buildCategoryPanel, PAGE_SIZE, pageCount };
