const {
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  escapeMarkdown,
} = require("discord.js");

// Painel do /carteira. Components V2: um container com o título e o avatar da pessoa no canto
// (Thumbnail do Section), um separador e o saldo embaixo.
const num = (n) => Number(n ?? 0).toLocaleString("pt-BR");

function buildWalletPanel({ name, avatarUrl, balance }) {
  const header = new SectionBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Carteira · ${escapeMarkdown(name)}`))
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatarUrl));

  return [
    new ContainerBuilder()
      .addSectionComponents(header)
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Saldo** · ${num(balance)}`)),
  ];
}

function buildNotice(content) {
  return [new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(content))];
}

module.exports = { buildWalletPanel, buildNotice };
