const { SectionBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require("discord.js");
const { ui } = require("./antiraid");

// Peças compartilhadas dos editores de mensagem do /menu. É o mesmo visual do editor do /mensagem
// (ui/mensagemPanels.js): cabeçalho com o seletor principal no topo e, no último container da tela,
// o rodapé com as setas de navegação lado a lado e, logo abaixo delas, o botão de prévia.
// Só monta os componentes: cada sistema continua com os próprios IDs e handlers.

const { text, divider, box, row, btn } = ui;

const EMOJI = {
  left: { name: "left2", id: "1576686022643814480" },
  right: { name: "right2", id: "1576686028587012217" },
  search: { name: "search", id: "1576686122501808438" },
};

const iconBtn = (id, emoji, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setEmoji(emoji).setStyle(style);

// Cabeçalho: título, separador e o seletor principal (um container só)
function editorHeader(title, select, { intro } = {}) {
  const container = box().addTextDisplayComponents(text(`## ${title}${intro ? `\n${intro}` : ""}`));
  container.addSeparatorComponents(divider());
  if (select) container.addActionRowComponents(row(select));
  return container;
}

// Rodapé dentro do último container: separador, setas, separador, prévia e a linha de resumo.
//   left / right: { id, disabled }  ·  preview: { id }  ·  info: texto pequeno embaixo (opcional)
//   title / hint: texto ao lado do botão de prévia (padrão igual ao /mensagem)
function addEditorFooter(container, { left, right, preview, info, title = "Prévia da mensagem", hint = "Veja o resultado completo antes de publicar." }) {
  container.addSeparatorComponents(divider());
  container.addActionRowComponents(
    row(iconBtn(left.id, EMOJI.left).setDisabled(Boolean(left.disabled)), iconBtn(right.id, EMOJI.right).setDisabled(Boolean(right.disabled)))
  );
  container.addSeparatorComponents(divider());
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**${title}**\n-# ${hint}`))
      .setButtonAccessory(iconBtn(preview.id, EMOJI.search))
  );
  if (info) container.addTextDisplayComponents(text(`-# ${info}`));
  return container;
}

// Seletor de formato da mensagem (igual ao "Formato do bloco" do /mensagem): título com o formato atual,
// uma frase curta e o select menu logo abaixo. Entra dentro do container da parte Aparência.
//   options: [{ value, label, desc }]  ·  current: value selecionado
function addFormatSelect(container, { customId, options, current, hint = "Como a mensagem aparece no canal." }) {
  const picked = options.find((o) => o.value === current);
  container.addTextDisplayComponents(text(`**Formato**  ·  \`${picked?.label ?? "Escolha"}\`\n-# ${hint}`));
  container.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId(customId)
        .setPlaceholder("Formato da mensagem")
        .addOptions(options.map((o) => ({ label: o.label, description: String(o.desc ?? "").slice(0, 100), value: o.value, default: o.value === current })))
    )
  );
  return container;
}

// Linha de voltar, solta embaixo dos containers (igual ao /mensagem)
const backRow = (id, label = "Voltar") => row(btn(id, label));

module.exports = { EMOJI, iconBtn, editorHeader, addEditorFooter, addFormatSelect, backRow };
