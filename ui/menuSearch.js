const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { textLabel, modal } = require("./modalHelpers");
const { buildBackButton } = require("./backButton");
const { buildSearchButton } = require("./mainMenu");

const TERM_EMOJI = "<:T_:1584809819087573055>";
const LIST_EMOJI = "<:liste:1584409778321629324>";

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const clip = (value, max) => {
  const s = String(value ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const safe = (value) => String(value ?? "").replaceAll("`", "'").replace(/\s+/g, " ").trim();

// Modal aberto pelo botão "Buscar" do /menu
function buildSearchModal() {
  return modal(
    "menu_search_modal",
    "Buscar sistema",
    textLabel({
      id: "query",
      label: "O que você quer configurar?",
      description: "Pode digitar o nome inteiro ou só um pedaço.",
      max: 60,
      min: 2,
      required: true,
      placeholder: "Ex: ticket, portaria, convites, bump...",
    })
  );
}

// Voltar e Pesquisar ficam FORA do container, na mesma linha, embaixo dele (com ou sem resultados)
function buildNavRow() {
  return buildBackButton("back_main").addComponents(buildSearchButton());
}

// Resultado da busca (só aparece quando a busca não leva direto a um sistema):
// título, o que foi pesquisado e cada sistema encontrado com o botão Abrir à direita.
function buildSearchResults({ query, results }) {
  const shown = clip(safe(query), 60);
  const total = `**${results.length}** ${results.length === 1 ? "resultado" : "resultados"}`;

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      text("## Pesquisar\n-# Painel › **Pesquisar**"),
      text(`- ${TERM_EMOJI} **${shown}**\n    - ${LIST_EMOJI} ${total}`)
    )
    .addSeparatorComponents(new SeparatorBuilder());

  if (!results.length) {
    container.addTextDisplayComponents(text("-# Tente outra palavra ou só o começo do nome."));
  }

  for (const r of results) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${r.label}**\n${r.parent ? `${r.parent} · ` : ""}${r.description}`))
        .setButtonAccessory(
          new ButtonBuilder().setCustomId(`menu_open:${r.key}`).setLabel("Abrir").setStyle(ButtonStyle.Secondary)
        )
    );
  }

  return [container, buildNavRow()];
}

module.exports = { buildSearchModal, buildSearchResults };
