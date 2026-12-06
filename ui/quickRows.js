const { ActionRowBuilder, SeparatorBuilder, SeparatorSpacingSize } = require("discord.js");

// Ajustes rápidos: em vez de empilhar todos os botões colados na mesma linha,
// distribui em linhas curtas (padrão: 2 por linha) com um respiro entre elas.
function addSpreadRows(container, buttons, perRow = 2) {
  const list = buttons.filter(Boolean);
  for (let i = 0; i < list.length; i += perRow) {
    if (i > 0) {
      container.addSeparatorComponents(
        new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small)
      );
    }
    container.addActionRowComponents(new ActionRowBuilder().addComponents(...list.slice(i, i + perRow)));
  }
  return container;
}

// Linha divisória entre blocos (ajustes / navegação).
function addDivider(container) {
  container.addSeparatorComponents(new SeparatorBuilder());
  return container;
}

module.exports = { addSpreadRows, addDivider };
