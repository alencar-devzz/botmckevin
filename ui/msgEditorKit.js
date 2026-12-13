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
  pencil3: { name: "pencil3", id: "1581545257869377596" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  touch: { name: "interaction", id: "1576686140130459881" },
  gear: { name: "settings2", id: "1579714999436185761" },
  send: { name: "send", id: "1576686091761885218" },
  more: { name: "more2", id: "1581544580015329290" },
  trash: { name: "trash", id: "1576686145683718164" },
  reload: { name: "reload2", id: "1576686116386381984" },
  on: { name: "on4", id: "1579996428456034514" },
  off: { name: "off4", id: "1579996465475100862" },
  left: { name: "left2", id: "1576686022643814480" },
  right: { name: "right2", id: "1576686028587012217" },
  search: { name: "search", id: "1576686122501808438" },
  up: { name: "up", id: "1576685975084732557" },
  down: { name: "down", id: "1576685981011148913" },
};

// Ícone de cada área do Resumo, pelo nome dela (Conteúdo = pincel, Aparência = paleta, Mídia = galeria...).
// A primeira regra que combinar vale; sem combinação, a área leva a engrenagem.
const ITEM_ICONS = [
  [/m[ií]dia|imagem|imagens|miniatura/i, "gallery"],
  [/apar[eê]ncia|visual|\bcor\b|cores|estilo|formato/i, "palette"],
  [/bot[oõ]es|intera[cç]/i, "touch"],
  [/publicar|envio|enviar/i, "send"],
  [/respostas?|avisos?/i, "pencil"],
  [/^(conte[uú]do|texto)$/i, "pencil3"],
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
  [/^(editar|definir|trocar)( t[ií]tulo e)? texto\b/i, "pencil3"],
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
function addFormatSelect(container, { customId, options, current, hint = "O Embed não pode ser misturado com Container ou Apenas imagem na mesma mensagem." }) {
  container.addTextDisplayComponents(text(`**Formato**  ·  como este bloco aparece\n-# ${hint}`));
  container.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId(customId)
        .setPlaceholder("Formato do bloco")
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


// ===========================================================================================
// PADRÃO ÚNICO (cópia fiel do editor do /mensagem: ui/mensagemPanels.js)
// Todos os editores de mensagem do /menu montam as telas com as funções abaixo, para que o
// layout, os títulos, os ícones e a navegação sejam sempre os mesmos. Cada sistema só passa
// os próprios IDs e os textos de resumo.
// ===========================================================================================

// As quatro partes do editor, com o nome na tela inicial, no seletor e o ícone de cada uma
const PART_META = {
  text: { hub: "Conteúdo", label: "Texto", desc: "Conteúdo e separadores", emoji: "pencil3" },
  media: { hub: "Mídia", label: "Mídia", desc: "Imagem principal e miniatura", emoji: "gallery" },
  look: { hub: "Aparência", label: "Aparência", desc: "Formato, cor e espaçamento", emoji: "palette" },
  btns: { hub: "Interações", label: "Botões", desc: "Botões e respostas", emoji: "touch" },
  msgs: { hub: "Respostas", label: "Respostas", desc: "Mensagens que o painel envia", emoji: "pencil" },
};

const quote = (value, max = 600) =>
  (String(value).length > max ? `${String(value).slice(0, max)}...` : String(value))
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

const sourceTag = (source) => (!source ? "`vazia`" : String(source).startsWith("db:") ? "`arquivo enviado`" : "`link`");

// Seletor das partes (igual ao "msg:part" do /mensagem). Sem opção "Resumo": a tela inicial é o Editor.
//   parts: lista de chaves ("text", "media", "look", "btns") que o sistema usa  ·  current: parte aberta
function partSelectMenu(customId, parts, current, { placeholder = "Escolha a parte da mensagem para editar", resumeValue = "home" } = {}) {
  return new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(placeholder)
    .addOptions([
      { label: "Resumo", description: "Situação da mensagem", value: resumeValue, default: current === "home" || current === resumeValue },
      ...parts.map((key) => ({ label: PART_META[key].label, description: PART_META[key].desc, value: key, default: key === current })),
    ]);
}

// Cabeçalho das telas de cada parte: "## Texto · Nome", separador e o seletor de partes
function partHead(partKey, name, select) {
  return editorHeader(`${PART_META[partKey].label} · ${name}`, select);
}

// Tela inicial do editor (cópia de buildBlocks do /mensagem):
//   container com "## <Nome> · Editor", o caminho e a linha de situação;
//   container "Editar mensagem" com (opcional) o seletor do item, as partes com ícone e a prévia completa;
//   e o Voltar solto embaixo.
//   name · trail (caminho antes de "Editor") · layout/color/image (linha de situação) · index/total
//   picker: { title, hint, select, addId?, addDisabled? }  ·  reset: { id, title?, hint? } (lixeira do item escolhido)
//   items: [{ part: "text"|"media"|"look"|"btns", sub, id }]  ·  previewId  ·  backId
function buildEditorHub({ select, name, trail = [], layout, color, image, index = 1, total = 1, picker, reset, items, previewId, backId, previewHint = "Confira o texto, as imagens e os botões antes de publicar." }) {
  const crumb = [...(trail.length ? trail : [name]), "**Editor**"].join(" › ");
  const head = box().addTextDisplayComponents(
    text(`## ${name} · Editor`),
    text(`-# ${crumb}`),
    text(`-# ${layout} · **${index}/${total}** · Layout · **${layout}** · Cor · **${color}** · Imagem · **${image ? "sim" : "não"}**`)
  );

  if (select) head.addSeparatorComponents(divider()).addActionRowComponents(row(select));

  const hub = box().addTextDisplayComponents(text("### Editar mensagem\n-# Escolha o que quer mudar.")).addSeparatorComponents(divider());
  // Seletor do item (blocos, regras...), com o botão + ao lado quando o sistema permite adicionar
  if (picker) {
    const label = text(`**${picker.title}**\n-# ${picker.hint}`);
    if (picker.addId) {
      hub.addSectionComponents(
        new SectionBuilder().addTextDisplayComponents(label).setButtonAccessory(iconBtn(picker.addId, EMOJI.more, ButtonStyle.Primary).setDisabled(Boolean(picker.addDisabled)))
      );
    } else {
      hub.addTextDisplayComponents(label);
    }
    hub.addActionRowComponents(row(picker.select));
  }
  // "<Item> selecionado" com a lixeira (igual ao bloco escolhido do /mensagem)
  if (reset) {
    hub.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${reset.title ?? "Mensagem selecionada"}**\n-# ${reset.hint ?? "As opções abaixo editam esta mensagem."}`))
        .setButtonAccessory(iconBtn(reset.id, EMOJI.trash, ButtonStyle.Danger))
    );
  }
  if (picker || reset) hub.addSeparatorComponents(divider());
  for (const it of items) {
    hub.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${PART_META[it.part].hub}**\n-# ${it.sub}`))
        .setButtonAccessory(iconBtn(it.id, EMOJI[PART_META[it.part].emoji]).setDisabled(Boolean(it.disabled)))
    );
  }
  hub.addSeparatorComponents(divider());
  hub.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**Prévia completa**\n-# ${previewHint}`))
      .setButtonAccessory(iconBtn(previewId, EMOJI.search))
  );
  return [head, hub, backRow(backId)];
}

// "Texto atual": citação do texto, contagem e os dois botões (Editar texto / Remover texto)
//   body: texto atual (vazio mostra "empty")  ·  info: linhas pequenas  ·  clearLabel: rótulo do botão de remover
function textBox({ body, empty = "Nenhum texto neste bloco.", info = [], editId, clearId, clearDisabled = false, clearLabel = "Remover texto", extraButtons = [] }) {
  // Sem o título "Texto atual" e sem as descrições: só o texto escrito (quando existe)
  const lines = String(body ?? "").trim() ? [quote(body)] : [];
  const container = box();
  if (lines.length) container.addTextDisplayComponents(text(lines.join("\n")));
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text("**Editar texto**  ·  emojis aceitos\n-# `[separador]` fino  ·  `[separador_largo]` espaçado."))
      .setButtonAccessory(iconBtn(editId, EMOJI.pencil3, ButtonStyle.Primary))
  );
  if (clearId) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${clearLabel}**\n-# Mantém imagens e botões da mensagem.`))
        .setButtonAccessory(iconBtn(clearId, EMOJI.trash, ButtonStyle.Danger).setDisabled(Boolean(clearDisabled)))
    );
  }
  if (extraButtons.length) container.addActionRowComponents(row(...extraButtons));
  return container;
}

// Imagem principal: ícone de galeria define/troca e, embaixo, a lixeira (e as setas, se o sistema tem posição)
function imageBox({ source, notes = [], setId, delId, upId, downId, upDisabled = true, downDisabled = true }) {
  const container = box().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**Imagem principal**  ${sourceTag(source)}\n${notes.map((n) => `-# ${n}`).join("\n")}`))
      .setButtonAccessory(iconBtn(setId, EMOJI.gallery, ButtonStyle.Primary))
  );
  const icons = [];
  if (upId) icons.push(iconBtn(upId, EMOJI.up).setDisabled(Boolean(upDisabled)));
  if (downId) icons.push(iconBtn(downId, EMOJI.down).setDisabled(Boolean(downDisabled)));
  icons.push(iconBtn(delId, EMOJI.trash, ButtonStyle.Danger).setDisabled(!source));
  container.addActionRowComponents(row(...icons));
  return container;
}

// Miniatura: ícone de galeria define/troca; com miniatura aparece a lixeira logo abaixo
function thumbBox({ source, tagText, notes = [], setId, delId, disabled = false }) {
  const container = box().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**Miniatura**  ${tagText ?? sourceTag(source)}\n${notes.map((n) => `-# ${n}`).join("\n")}`))
      .setButtonAccessory(iconBtn(setId, EMOJI.gallery, ButtonStyle.Primary).setDisabled(Boolean(disabled)))
  );
  if (source && delId) container.addActionRowComponents(row(iconBtn(delId, EMOJI.trash, ButtonStyle.Danger)));
  return container;
}

// Cor da barra (select) + Cor sob medida (hexadecimal) + Espaçamento amplo: o trio da Aparência do /mensagem
function addColorPick(container, { selectId, options, label, hint, hexId, hex, divide = false }) {
  if (divide) container.addSeparatorComponents(divider()); // linha entre o Formato e a Cor da barra, igual ao /mensagem
  container.addTextDisplayComponents(text(`**Cor da barra**  ·  \`${label}\`\n-# ${hint}`));
  container.addActionRowComponents(row(new StringSelectMenuBuilder().setCustomId(selectId).setPlaceholder("Escolha uma cor pronta").addOptions(options)));
  if (hexId) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**Cor sob medida**  ·  ${hex ? `\`${hex}\`` : "nenhuma"}\n-# Qualquer cor em hexadecimal, como #FF8800.`))
        .setButtonAccessory(iconBtn(hexId, EMOJI.brush))
    );
  }
  return container;
}

function addWideToggle(container, { id, on }) {
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**Espaçamento amplo**  ·  ${on ? "ligado" : "desligado"}\n-# Os separadores deste bloco ficam maiores.`))
      .setButtonAccessory(iconBtn(id, on ? EMOJI.on : EMOJI.off))
  );
  return container;
}

// Rodapé de uma parte: setas (anterior/próxima, desligadas nas pontas), prévia e a linha de situação.
// Igual ao addPartFooter do /mensagem. Depois dos containers vai o Voltar solto (backRow).
//   order: chaves das partes do sistema  ·  current: parte aberta  ·  goId(parte): id do botão de seta
function addPartNav(container, { order, current, goId, previewId, info }) {
  const at = order.indexOf(current);
  const prev = order[at - 1];
  const next = order[at + 1];
  return addEditorFooter(container, {
    left: { id: goId(prev ?? current), disabled: !prev },
    right: { id: goId(next ?? current), disabled: !next },
    preview: { id: previewId },
    info,
  });
}

module.exports = { PART_META, quote, sourceTag, partSelectMenu, partHead, buildEditorHub, textBox, imageBox, thumbBox, addColorPick, addWideToggle, addPartNav, EMOJI, addAction, autoEmoji, withAutoIcon, itemEmoji, iconBtn, editorHeader, addEditorFooter, addFormatSelect, backRow, buildEditorOverview, overviewSelect };
