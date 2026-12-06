const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  ActionRowBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
} = require("discord.js");

// Helpers de layout dos "Ajustes rápidos" do /menu.
// Em vez de um bloco único com todos os botões colados, cada opção principal vira
// uma linha própria (título em negrito + mini descrição + botão ao lado) e o resto
// é dividido em containers com subtítulo.

const td = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));

// Container novo com subtítulo em negrito e mini descrição logo abaixo.
function group(title, desc) {
  return new ContainerBuilder().addTextDisplayComponents(td(desc ? `**${title}**\n-# ${desc}` : `**${title}**`));
}

// Uma opção por linha: texto à esquerda, botão à direita.
function addSetting(container, title, desc, button) {
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(td(desc ? `**${title}**\n-# ${desc}` : `**${title}**`))
      .setButtonAccessory(button)
  );
  return container;
}

// Botões em linhas curtas (padrão: 2 por linha), com respiro entre elas.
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

function addDivider(container) {
  container.addSeparatorComponents(new SeparatorBuilder());
  return container;
}

const stateTag = (v) => (v ? "**ativado**" : "**desativado**");

module.exports = { group, addSetting, addSpreadRows, addDivider, stateTag };
