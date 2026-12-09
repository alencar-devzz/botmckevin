const { SectionBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require("discord.js");
const { ui } = require("./antiraid");

// Peças compartilhadas dos editores de mensagem do /menu. É o mesmo visual do editor do /mensagem
// (ui/mensagemPanels.js): cabeçalho com o seletor principal no topo e, no último container da tela,
// o rodapé com as setas de navegação lado a lado e, logo abaixo delas, o botão de prévia.
// Só monta os componentes: cada sistema continua com os próprios IDs e handlers.

const { text, divider, box, row, btn } = ui;

const EMOJI = {
  brush: { name: "brush", id: "1576685999700967456" },
  palette: { name: "palette", id: "1579377343821254716" },
  pencil: { name: "pencil4", id: "1579704719960580226" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  touch: { name: "interaction", id: "1576686140130459881" },
  gear: { name: "settings2", id: "1579714999436185761" },
  send: { name: "send", id: "1576686091761885218" },
  more: { name: "more", id: "1576686110333992990" },
  trash: { name: "trash", id: "1576686145683718164" },
  reload: { name: "reload2", id: "1576686116386381984" },
  on: { name: "on4", id: "1579996428456034514" },
  off: { name: "off4", id: "1579996465475100862" },
  left: { name: "left2", id: "1576686022643814480" },
  right: { name: "right2", id: "1576686028587012217" },
  search: { name: "search", id: "1576686122501808438" },
};

// Ícone de cada área do Resumo, pelo nome dela (Conteúdo = pincel, Aparência = paleta, Mídia = galeria...).
// A primeira regra que combinar vale; sem combinação, a área leva a engrenagem.
const ITEM_ICONS = [
  [/m[ií]dia|imagem|imagens|miniatura/i, "gallery"],
  [/apar[eê]ncia|visual|\bcor\b|cores|estilo|formato/i, "palette"],
  [/bot[oõ]es|intera[cç]/i, "touch"],
  [/publicar|envio|enviar/i, "send"],
  [/respostas?|avisos?/i, "pencil"],
  [/conte[uú]do|texto|mensagem|t[ií]tulo/i, "brush"],
];
const itemEmoji = (title) => EMOJI[ITEM_ICONS.find(([re]) => re.test(String(title ?? "")))?.[1] ?? "gear"];

// Ícone de um botão de texto, pelo rótulo (usado nos editores que ainda têm botões com texto).
// Botões de sair/confirmar, de liga/desliga e "Nome: Sim/Não" ficam sem ícone de propósito:
// o /menu troca esses últimos pelo on4/off4 e o Voltar é movido para fora do container.
const NO_ICON = /^(voltar|cancelar|confirmar|fechar|continuar|sim|n[aã]o|ativar|desativar|ligar|desligar)\b|:\s*(sim|n[aã]o)$/i;
const LABEL_ICONS = [
  [/pr[eé]-?visualiz|pr[eé]via/i, "search"],
  [/restaurar|resetar/i, "reload"],
  [/remover|apagar|excluir|limpar/i, "trash"],
  [/\bcor\b|cores|paleta|apar[eê]ncia/i, "palette"],
  [/imagem|imagens|miniatura|m[ií]dia/i, "gallery"],
  [/adicionar|novo\b|nova\b/i, "more"],
  [/link|bot[aã]o|bot[oõ]es/i, "touch"],
  [/publicar|enviar/i, "send"],
  [/editar|definir|trocar|texto|padr[aã]o|respostas?/i, "pencil"],
];
function autoEmoji(label) {
  const clean = String(label ?? "").replace(/[*_~`|]/g, "").trim();
  if (!clean || NO_ICON.test(clean)) return null;
  const key = LABEL_ICONS.find(([re]) => re.test(clean))?.[1];
  return key ? { ...EMOJI[key] } : null;
}
// Põe o ícone certo num botão que já tem texto (mantém o texto e o estilo)
function withAutoIcon(button, label) {
  const emoji = autoEmoji(label);
  if (emoji) button.setEmoji(emoji);
  return button;
}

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

// Uma ação do editor no estilo do /mensagem: título em negrito, descrição pequena e, à direita,
// o botão cinza só com o ícone (nada de botão com texto solto). Entra dentro do container da parte.
//   emoji: chave do EMOJI (ex.: "pencil", "palette", "gallery", "reload", "on", "off")  ·  style: ButtonStyle
function addAction(container, { title, desc, id, emoji = "pencil", style = ButtonStyle.Secondary, disabled = false }) {
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**${title}**${desc ? `\n-# ${desc}` : ""}`))
      .setButtonAccessory(iconBtn(id, EMOJI[emoji] ?? emoji, style).setDisabled(Boolean(disabled)))
  );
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

// Tela inicial dos editores: cópia do Resumo do /mensagem (ui/mensagemPanels.js > buildOverview).
// Cabeçalho com o seletor "Escolha o que configurar", container de informações, container com as áreas
// (cada uma com o ícone dela: pincel, galeria, paleta...) e a prévia com a lupa, e a linha de baixo.
//   title / intro: cabeçalho  ·  select: StringSelectMenuBuilder (placeholder "Escolha o que configurar")
//   infoTitle / infoLines: container de informações (igual ao "Rascunho")
//   extra: containers opcionais entre as informações e as áreas (ex.: escolha de bloco)
//   items: [{ title, sub, id, emoji?, button? }]  ·  preview: { id, label?, hint? }  ·  footer: [ButtonBuilder] (linha solta embaixo)
function buildEditorOverview({ title, intro = "Escolha uma área para editar.", select, infoTitle = "Mensagem", infoLines = [], extra = [], items = [], preview, footer = [] }) {
  const head = editorHeader(title, select, { intro });
  const info = box().addTextDisplayComponents(text([`### ${infoTitle}`, ...infoLines].join("\n")));

  const areas = box();
  items.forEach((it, i) => {
    areas.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${it.title}**\n-# ${it.sub}`))
        .setButtonAccessory(it.button ?? iconBtn(it.id, it.emoji ?? itemEmoji(it.title)))
    );
  });
  // Prévia igual à do rodapé das partes: texto à esquerda e o botão cinza só com a lupa
  if (preview) {
    areas.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${preview.label ?? "Prévia da mensagem"}**\n-# ${preview.hint ?? "Veja o resultado completo antes de publicar."}`))
        .setButtonAccessory(iconBtn(preview.id, EMOJI.search))
    );
  }

  const out = [head, info, ...extra, areas];
  if (footer.length) out.push(row(...footer));
  return out;
}

// Seletor da tela inicial (igual ao "msg:nav" do /mensagem): a primeira opção é o Resumo
//   parts: [{ key, label, desc }]  ·  current: chave selecionada
function overviewSelect(customId, parts, current = "home") {
  return new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder("Escolha o que configurar")
    .addOptions(parts.map((p) => ({ label: p.label, description: String(p.desc ?? "").slice(0, 100), value: p.key, default: p.key === current })));
}

// Linha de voltar, solta embaixo dos containers (igual ao /mensagem)
const backRow = (id, label = "Voltar") => row(btn(id, label));

module.exports = { EMOJI, addAction, autoEmoji, withAutoIcon, itemEmoji, iconBtn, editorHeader, addEditorFooter, addFormatSelect, backRow, buildEditorOverview, overviewSelect };
