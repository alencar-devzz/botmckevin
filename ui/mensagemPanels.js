const {
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  ButtonStyle,
  ButtonBuilder,
  SectionBuilder,
} = require("discord.js");
const { ui } = require("./antiraid");
const { LIMITS, MSG_LAYOUTS, COLORS, BUTTON_STYLES, PLACES, RESPONSE_MODES, isStored, hasResponse } = require("../utils/msgBuilder/store");
const { paletteLabel: colorLabel, colorOptions } = require("../utils/msgBuilder/palette");
const { textLength, totalTextLength, blockHasContent } = require("../utils/msgBuilder/render");

// Painéis do Criador de mensagens (comando /mensagem). Tudo em Components V2.
// IDs dos componentes: "msg:<área>:<ação>". Mesmo visual do Anti-Raid: containers sem cor,
// um assunto por container, seletores para navegar e os botões de ação embaixo.

const { text, clip, divider, btn, row, tag, box } = ui;

const num = (n) => Number(n).toLocaleString("pt-BR");

// Emojis do próprio bot usados nos atalhos e nos botões de ícone do editor
const E = {
  more: { name: "more2", id: "1581544580015329290" },
  pencil3: { name: "pencil3", id: "1581545257869377596" },
  palette: { name: "palette", id: "1579377343821254716" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  brush: { name: "brush", id: "1576685999700967456" },
  touch: { name: "interaction", id: "1576686140130459881" },
  search: { name: "search", id: "1576686122501808438" },
  up: { name: "up", id: "1576685975084732557" },
  down: { name: "down", id: "1576685981011148913" },
  trash: { name: "trash", id: "1576686145683718164" },
};
const iconBtn = (id, emoji, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setEmoji(emoji).setStyle(style);

// Cabeçalho: título + (opcional) frase curta e linhas de componentes
function header(title, { intro, rows = [] } = {}) {
  const container = box().addTextDisplayComponents(text(`## ${title}${intro ? `\n${intro}` : ""}`));
  container.addSeparatorComponents(divider());
  if (rows.length) container.addActionRowComponents(...rows);
  return container;
}

const notice = (content) => [box().addTextDisplayComponents(text(content))];

// ---------- menu expansível (Collapsible, tipo 24) ----------
// O discord.js 14 ainda não tem builder para ele, então o JSON é montado na mão e entra no fim do container
// (mesmo método do Overflow Menu em ui/ticket.js). Abrir e fechar acontece só no cliente, sem interação.
// Docs: https://docs.discord.com/developers/components/reference#collapsible
const COLLAPSIBLE_TYPE = 24;

const collapsibleItem = (label, description, sections, expanded = false) => ({
  label: label.slice(0, 100),
  description: description.slice(0, 100),
  expanded,
  components: sections.map((s) => s.toJSON()),
});

function withCollapsible(container, items) {
  const toJSON = container.toJSON.bind(container);
  container.toJSON = (...args) => {
    const json = toJSON(...args);
    json.components = [...(json.components ?? []), { type: COLLAPSIBLE_TYPE, items }];
    return json;
  };
  return container;
}

// Seção com texto à esquerda e botão à direita
const optionRow = (title, sub, button) =>
  new SectionBuilder().addTextDisplayComponents(text(`**${title}**\n-# ${sub}`)).setButtonAccessory(button);

// Um único menu expansível "Continuar". Ao abrir: "Editar mensagem" (Escolher, que troca a tela pela dos botões
// Colar ID / Colar link) e "Continuar o rascunho" (abre o editor).
const pencilBtn = (id, label) => btn(id, label).setEmoji(E.pencil3);

function buildStartMenu() {
  return [
    collapsibleItem("Continuar", "Rascunho ou mensagem enviada", [
      optionRow("Editar mensagem", "Muda uma que já está no canal", pencilBtn("msg:go:editpick", "Escolher")),
      optionRow("Continuar o rascunho", "Container · continua de onde parou", btn("msg:draft:continue", "Continuar").setEmoji(RIGHT_EMOJI)),
    ]),
  ];
}

// Tela que substitui o painel ao clicar em "Escolher": Colar ID e Colar link, botões à direita
function buildEditPick() {
  const pick = box()
    .addTextDisplayComponents(text("## Editar mensagem\n-# Escolha como encontrar a mensagem que eu já enviei."))
    .addSeparatorComponents(divider())
    .addSectionComponents(optionRow("Colar ID", "O ID de uma mensagem já enviada", btn("msg:edit:id", "Colar ID")))
    .addSectionComponents(optionRow("Colar link", "O link de uma mensagem já enviada", btn("msg:edit:link", "Colar link")));
  return [pick, row(btn("msg:go:home", "Voltar"))];
}

const editLine = (guild, draft) =>
  draft.editTarget
    ? [`**Editando**  [mensagem enviada](https://discord.com/channels/${guild.id}/${draft.editTarget.channelId}/${draft.editTarget.messageId})  ·  publicar salva nela`]
    : [];

// ---------- resumos ----------

const currentBlock = (draft) => draft.blocks[draft.cursor];

function blockSummary(b) {
  const bits = [];
  const len = textLength(b.text);
  bits.push(len ? `${num(len)} caracteres` : "sem texto");
  if (b.image) bits.push("imagem");
  if (b.thumb) bits.push("miniatura");
  if (b.buttons.length) bits.push(`${b.buttons.length} botão(ões)`);
  return bits.join(", ");
}

const sourceTag = (source) => (!source ? "`vazia`" : isStored(source) ? "`arquivo enviado`" : "`link`");

// ---------- mensagem pública do comando ----------

function buildMessageHome(guild) {
  // O botão fica dentro da caixa, ao lado direito dos textos (por isso a imagem do servidor não aparece aqui)
  const head = box()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text("## Criador de mensagens"),
          text(`Monte, revise e publique mensagens de **${clip(guild.name, 60)}**.\n-# O rascunho é pessoal: cada pessoa da equipe edita o seu.`)
        )
        .setButtonAccessory(btn("msg:open", "Abrir editor", ButtonStyle.Primary))
    )
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(
      text(
        [
          "### Recursos",
          `**Blocos**  até ${LIMITS.blocks} caixas por mensagem`,
          "**Formatos**  Container, Apenas imagem ou Embed",
          "**Texto**  markdown, separadores e emojis do servidor",
          "**Mídia**  imagem principal e miniatura, por envio ou link",
          `**Botões**  até ${LIMITS.buttons} por bloco, com link ou com resposta ao clique`,
          "**Respostas**  texto puro, embed ou Componentes V2",
          "**Áudio**  arquivo de áudio ou vídeo anexado junto",
        ].join("\n")
      ),
      text(
        [
          "### Como funciona",
          "-# Abra o editor, monte os blocos, confira a prévia e publique.",
        ].join("\n")
      )
    );

  return [head];
}

// ---------- resumo do rascunho ----------

function buildOverview({ guild, draft, report }) {
  const images = draft.blocks.reduce((n, b) => n + (b.image ? 1 : 0) + (b.thumb ? 1 : 0), 0);
  const buttons = draft.blocks.reduce((n, b) => n + b.buttons.length, 0);
  const filled = draft.blocks.filter(blockHasContent).length;
  const channel = draft.channelId && guild.channels.cache.has(draft.channelId) ? `<#${draft.channelId}>` : "`não escolhido`";

  const layoutName = MSG_LAYOUTS[draft.blocks[0]?.layout]?.label ?? "Container";
  const summary = [
    "## Criador de mensagens",
    "-# Menu › **Criador de mensagens**",
    `- Rascunho · **${layoutName}** com ${draft.blocks.length} ${draft.blocks.length === 1 ? "bloco" : "blocos"}`,
    draft.editTarget
      ? `  - Editando uma [mensagem enviada](https://discord.com/channels/${guild.id}/${draft.editTarget.channelId}/${draft.editTarget.messageId})`
      : `  - Canal de envio: ${channel}`,
  ].join("\n");

  // Estilo do painel de referência: título, caminho e resumo no topo; embaixo, o menu expansível (Collapsible)
  const head = box().addTextDisplayComponents(text(summary)).addSeparatorComponents(divider());

  const rascunho = box().addTextDisplayComponents(
    text(
      [
        "### Rascunho",
        `**Blocos**  \`${draft.blocks.length} de ${LIMITS.blocks}\`  (${filled} com conteúdo)`,
        `**Texto**  \`${num(totalTextLength(draft.blocks))} de ${num(LIMITS.textTotal)}\` caracteres`,
        `**Imagens**  \`${images}\`  ·  **Botões**  \`${buttons}\``,
        `**Áudio**  ${draft.audio.source ? `\`${clip(draft.audio.name ?? "arquivo", 60)}\`` : "`nenhum`"}`,
        `**Canal de envio**  ${channel}`,
        ...editLine(guild, draft),
        `**Situação**  ${report.ready ? "`Pronto para enviar`" : "`Incompleto`"}`,
        ...report.problems.map((p) => `-# ${p}`),
        ...report.warnings.map((w) => `-# ${w}`),
      ].join("\n")
    )
  );

  // Botões só com o emoji de lápis, sem texto, ao lado direito de cada linha
  const pencil = (id) => new ButtonBuilder().setCustomId(id).setEmoji(E.pencil3).setStyle(ButtonStyle.Secondary);

  const montar = collapsibleItem(
    "Montar",
    "Conteúdo, áudio ou publicação",
    [
      optionRow("Conteúdo visual", "texto, mídia e aparência de cada bloco", pencil("msg:go:blocks")),
      optionRow("Áudio", "arquivo de áudio ou vídeo enviado junto com a mensagem", pencil("msg:go:audio")),
      optionRow("Publicar", "escolher o canal e publicar (ou salvar a edição)", pencil("msg:go:send")),
    ],
    true
  );

  // Um único Collapsible no fim do container principal: "Montar" já aberto e "Continuar" fechado
  withCollapsible(head, [montar, ...buildStartMenu()]);

  return [head, rascunho, row(btn("msg:close", "Fechar"))];
}

// ---------- conteúdo visual (tela para onde o editor volta) ----------

// Ao sair do editor de blocos (Voltar) aparece esta tela, no mesmo estilo do resumo,
// com um botão cinza só com o pincel, do lado direito, para abrir o editor de novo.
function buildContent({ draft }) {
  const b = currentBlock(draft);
  const head = header("Criador de mensagens");

  const card = box()
    .addTextDisplayComponents(
      text(`### Montagem da mensagem\n-# Blocos em uso: ${draft.blocks.length} de ${LIMITS.blocks}  ·  formato ${MSG_LAYOUTS[b.layout]?.label ?? "Container"}`)
    )
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text("**Continuar editando**\n-# Escreva o texto, coloque imagens e botões e escolha as cores de cada bloco."))
        .setButtonAccessory(iconBtn("msg:go:blocks", E.brush))
    )
    .addTextDisplayComponents(text("-# O formato (container, embed ou só imagem) é escolhido na aparência de cada bloco."));

  return [head, card, row(btn("msg:go:home", "Voltar"))];
}

// ---------- blocos ----------

const PARTS = {
  text: ["Texto", "Conteúdo e separadores"],
  media: ["Mídia", "Imagem principal e miniatura"],
  look: ["Aparência", "Formato, cor e espaçamento"],
  btns: ["Botões", `Até ${LIMITS.buttons} botões extras`],
};

function partSelect(current) {
  return row(
    new StringSelectMenuBuilder()
      .setCustomId("msg:part")
      .setPlaceholder("Escolha a parte do bloco para editar")
      .addOptions(
        Object.entries(PARTS).map(([value, [label, description]]) => ({ label, description, value, default: value === current }))
      )
  );
}

// As quatro partes de um bloco, com o resumo de cada uma (usado nos atalhos com emoji)
function blockParts(b) {
  const len = textLength(b.text);
  const imgs = b.image && b.thumb ? "Imagem principal e miniatura" : b.image ? "Só a imagem principal" : b.thumb ? "Só a miniatura" : "Nenhuma imagem enviada";
  return [
    { view: "text", emoji: E.pencil3, short: "Texto", title: "Texto do bloco", sub: len ? `${num(len)} caracteres escritos` : "Nada escrito ainda" },
    { view: "media", emoji: E.gallery, short: "Imagens", title: "Imagens", sub: imgs },
    { view: "look", emoji: E.palette, short: "Visual", title: "Visual do bloco", sub: `${MSG_LAYOUTS[b.layout]?.label ?? "Container"} · ${colorLabel(b.color)}${b.wide ? " · espaço amplo" : ""}` },
    { view: "btns", emoji: E.touch, short: "Botões", title: "Botões e respostas", sub: b.buttons.length ? `${b.buttons.length} de ${LIMITS.buttons} botões` : "Sem botões ainda" },
  ];
}

// Rodapé das telas de cada parte do bloco (Texto, Imagens, Visual, Botões). Fica dentro do último
// container da tela, entre separadores: voltar e avançar lado a lado e, logo abaixo, a prévia
// com um resumo da parte que está aberta.
const PART_ORDER = ["text", "media", "look", "btns"];
const LEFT_EMOJI = { name: "left2", id: "1576686022643814480" };
const RIGHT_EMOJI = { name: "right2", id: "1576686028587012217" };

function addPartFooter(container, draft, current) {
  const at = PART_ORDER.indexOf(current);
  const prev = PART_ORDER[at - 1];
  const next = PART_ORDER[at + 1];
  const part = blockParts(currentBlock(draft)).find((p) => p.view === current);

  container.addSeparatorComponents(divider());
  container.addActionRowComponents(
    row(
      iconBtn(`msg:go:${prev ?? current}`, LEFT_EMOJI).setDisabled(!prev),
      iconBtn(`msg:go:${next ?? current}`, RIGHT_EMOJI).setDisabled(!next)
    )
  );
  container.addSeparatorComponents(divider());
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text("**Prévia da mensagem**\n-# Veja o resultado completo antes de publicar."))
      .setButtonAccessory(iconBtn("msg:prev", E.search))
  );
  container.addTextDisplayComponents(text(`-# Bloco ${draft.cursor + 1} de ${draft.blocks.length}  ·  ${part?.sub ?? ""}`));
  return container;
}

// Linha de navegação dos painéis de cada parte do bloco
function partNav(draft, view) {
  return row(
    btn("msg:go:blocks", "Blocos"),
    btn(`msg:blk:prev:${view}`, "Bloco anterior").setDisabled(draft.cursor === 0),
    btn(`msg:blk:next:${view}`, "Próximo bloco").setDisabled(draft.cursor >= draft.blocks.length - 1)
  );
}

const partTitle = (draft, name) => header(`${name} do bloco ${draft.cursor + 1}`, { rows: [partSelect(null)] });

// Tela inicial do editor, igual ao /mensagem de referência: um container só com o botão +, o seletor dos
// blocos, a lixeira do bloco escolhido (quando há mais de um), as partes com ícone e a prévia completa.
const PART_LABELS = { text: "Conteúdo", media: "Mídia", look: "Aparência", btns: "Interações" };

function buildBlocks({ draft }) {
  const b = currentBlock(draft);
  const total = draft.blocks.length;
  const layoutName = (blk) => MSG_LAYOUTS[blk.layout]?.label ?? "Container";
  const blockName = (blk, i) => `${layoutName(blk)} ${i + 1}`;

  const head = box().addTextDisplayComponents(
    text("## Mensagem · Editor"),
    text("-# Mensagem › **Editor**"),
    text(`-# ${layoutName(b)} · **${draft.cursor + 1}/${total}** · Layout · **${layoutName(b)}** · Cor · **${colorLabel(b.color)}** · Imagem · **${b.image || b.thumb ? "sim" : "não"}**`)
  );

  const hub = box()
    .addTextDisplayComponents(text("### Editar mensagem\n-# Escolha o que quer mudar."))
    .addSeparatorComponents(divider())
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**Blocos da mensagem** · ${total}/${LIMITS.blocks}\n-# Selecione o bloco que quer editar.`))
        .setButtonAccessory(iconBtn("msg:blk:add", E.more, ButtonStyle.Primary).setDisabled(total >= LIMITS.blocks))
    )
    .addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId("msg:blk:pick")
          .setPlaceholder("Escolha o bloco para editar")
          .addOptions(
            draft.blocks.map((blk, i) => ({
              label: blockName(blk, i),
              description: clip(blockSummary(blk), 100),
              value: String(i),
              default: i === draft.cursor,
            }))
          )
      )
    );

  // Com mais de um bloco aparece a lixeira do bloco escolhido (e a ordem, em ícones pequenos)
  if (total > 1) {
    hub.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${blockName(b, draft.cursor)} selecionado**\n-# As opções abaixo editam este bloco.`))
        .setButtonAccessory(iconBtn("msg:blk:del", E.trash, ButtonStyle.Danger))
    );
    hub.addActionRowComponents(
      row(
        iconBtn("msg:blk:up", E.up).setDisabled(draft.cursor === 0),
        iconBtn("msg:blk:down", E.down).setDisabled(draft.cursor >= total - 1)
      )
    );
  }

  hub.addSeparatorComponents(divider());
  for (const part of blockParts(b)) {
    hub.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**${PART_LABELS[part.view]}**\n-# ${part.sub}`))
        .setButtonAccessory(iconBtn(`msg:go:${part.view}`, part.emoji))
    );
  }
  hub.addSeparatorComponents(divider());
  hub.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text("**Prévia completa**\n-# Confira todos os blocos, imagens e botões antes de publicar."))
      .setButtonAccessory(iconBtn("msg:prev", E.search))
  );

  return [head, hub, row(btn("msg:go:content", "Voltar"))];
}

// ---------- texto ----------

const quote = (value, max = 600) =>
  (value.length > max ? `${value.slice(0, max)}...` : value)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

function buildTextPanel({ draft }) {
  const b = currentBlock(draft);

  // Sem o título "Texto atual" e sem as descrições: só o texto escrito (quando existe)
  const atual = box();
  if (b.text.trim()) atual.addTextDisplayComponents(text(quote(b.text)));
  atual
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text("**Editar texto**  ·  emojis aceitos\n-# `[separador]` fino  ·  `[separador_largo]` espaçado  ·  `[botao1]` posiciona o botão 1."))
        .setButtonAccessory(iconBtn("msg:txt:edit", E.pencil3, ButtonStyle.Primary))
    )
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text("**Remover texto**\n-# Mantém imagens e botões. Se houver apenas áudio, somente ele será enviado."))
        .setButtonAccessory(iconBtn("msg:txt:clear", E.trash, ButtonStyle.Danger).setDisabled(!b.text.trim()))
    );

  return [partTitle(draft, "Texto"), addPartFooter(atual, draft, "text"), partNav(draft, "text")];
}

// ---------- mídia ----------

function buildMediaPanel({ draft }) {
  const b = currentBlock(draft);

  const above = b.imagePos === "above";
  const posLocked = b.layout === "embed" || b.layout === "image";
  const posNote =
    b.layout === "embed"
      ? "No Embed, a imagem fica sempre no fim do embed."
      : b.layout === "image"
        ? "No formato Apenas imagem não há texto para posicionar."
        : `Hoje ela fica **${above ? "acima" : "abaixo"} do texto**. Setas movem, a lixeira remove.`;

  // Imagem principal: ícone de galeria define/troca; abaixo, setas (posição) e lixeira
  const principal = box()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**Imagem principal**  ${sourceTag(b.image)}\n-# ${posNote}\n-# Arquivo enviado ou link (png, jpg, gif ou webp).`))
        .setButtonAccessory(iconBtn("msg:med:main", E.gallery, ButtonStyle.Primary))
    )
    .addActionRowComponents(
      row(
        iconBtn("msg:med:up", E.up).setDisabled(!b.image || posLocked || above),
        iconBtn("msg:med:down", E.down).setDisabled(!b.image || posLocked || !above),
        iconBtn("msg:med:xmain", E.trash, ButtonStyle.Danger).setDisabled(!b.image)
      )
    );

  const miniatura = box().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        text(
          `**Miniatura**  ${sourceTag(b.thumb)}\n-# Fica ao lado do primeiro trecho de texto. ${
            b.layout === "image" ? "Não aparece no formato Apenas imagem." : b.layout === "embed" ? "No Embed, aparece no canto do embed." : "Sem texto no bloco, ela não aparece."
          }`
        )
      )
      .setButtonAccessory(iconBtn("msg:med:thumb", E.gallery, ButtonStyle.Primary))
  );
  if (b.thumb) miniatura.addActionRowComponents(row(iconBtn("msg:med:xthumb", E.trash, ButtonStyle.Danger)));

  return [partTitle(draft, "Mídia"), principal, addPartFooter(miniatura, draft, "media"), partNav(draft, "media")];
}

// ---------- aparência ----------

const ON_EMOJI = { name: "on4", id: "1579996428456034514" };
const OFF_EMOJI = { name: "off4", id: "1579996465475100862" };

function buildLookPanel({ draft }) {
  const b = currentBlock(draft);
  const tintable = b.layout === "box" || b.layout === "embed";

  const formatSelect = new StringSelectMenuBuilder()
    .setCustomId("msg:look:format")
    .setPlaceholder("Formato do bloco")
    .addOptions(Object.entries(MSG_LAYOUTS).map(([value, i]) => ({ label: i.label, description: i.desc, value, default: b.layout === value })));

  const colorSelect = new StringSelectMenuBuilder()
    .setCustomId("msg:look:color")
    .setPlaceholder("Selecione a cor da barra")
    .addOptions(colorOptions(b.color));

  // Tudo da aparência num container só: formato, cor (com "Outra cor" no próprio select) e espaçamento
  const look = box()
    .addTextDisplayComponents(text("**Formato**  ·  como este bloco aparece\n-# O Embed não pode ser misturado com Container ou Apenas imagem na mesma mensagem."))
    .addActionRowComponents(row(formatSelect))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(
      text(`**Cor da barra**  ·  \`${colorLabel(b.color)}\`\n-# ${tintable ? "Aparece na lateral do bloco." : "A cor só vale nos formatos Container e Embed."}`)
    )
    .addActionRowComponents(row(colorSelect))
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(`**Espaçamento amplo**  ·  ${b.wide ? "ligado" : "desligado"}\n-# Os separadores deste bloco ficam maiores.`))
        .setButtonAccessory(iconBtn("msg:look:wide", b.wide ? ON_EMOJI : OFF_EMOJI))
    );

  return [partTitle(draft, "Aparência"), addPartFooter(look, draft, "look"), partNav(draft, "look")];
}

// ---------- botões ----------

// O que o botão faz ao ser clicado
function buttonKind(x) {
  if (x.url) return "`link`";
  if (!hasResponse(x)) return `\`decorativo, ${BUTTON_STYLES[x.style] ?? "Cinza"}\``;
  return `\`resposta: ${RESPONSE_MODES[x.response.mode].label}, ${BUTTON_STYLES[x.style] ?? "Cinza"}\``;
}

function buildButtonsPanel({ draft }) {
  const b = currentBlock(draft);

  const lines = b.buttons.length
    ? b.buttons.map((x, i) => {
        const name = x.label ? clip(x.label, 40) : "só emoji";
        return `**${i + 1}**  ${name}  ${buttonKind(x)}  \`${PLACES[x.place] ?? PLACES.inside}\``;
      })
    : ["-# Nenhum botão neste bloco."];

  const lista = box().addTextDisplayComponents(
    text(
      [
        `### Botões extras  (${b.buttons.length} de ${LIMITS.buttons})`,
        "-# Com link, o botão abre o endereço. Sem link, ele pode responder ao clique com texto, embed ou Componentes V2.",
        "-# Para colocar em qualquer ponto, escreva `[botao1]`, `[botao2]`... no texto do bloco.",
        ...lines,
      ].join("\n")
    )
  );

  const acoes = box().addActionRowComponents(
    ...b.buttons.map((x, i) =>
      row(
        btn(`msg:btn:edit:${i}`, `Editar botão ${i + 1}`),
        btn(`msg:btn:resp:${i}`, `Resposta ${i + 1}`, hasResponse(x) ? ButtonStyle.Primary : ButtonStyle.Secondary).setDisabled(Boolean(x.url)),
        iconBtn(`msg:btn:del:${i}`, E.trash, ButtonStyle.Danger)
      )
    ),
    row(iconBtn("msg:btn:add", E.more, ButtonStyle.Success).setDisabled(b.buttons.length >= LIMITS.buttons))
  );

  return [partTitle(draft, "Botões"), lista, addPartFooter(acoes, draft, "btns"), partNav(draft, "btns")];
}

// ---------- resposta do botão ----------

const respButton = (draft) => currentBlock(draft).buttons[draft.btnCursor];
const buttonName = (x) => (x.label ? clip(x.label, 40) : "só emoji");
const maxRespText = (mode) => LIMITS.respText[mode] ?? LIMITS.respText.text;

const respSourceTag = (source) => (!source ? "`vazia`" : isStored(source) ? "`arquivo enviado`" : "`link`");

function buildResponsePanel({ draft }) {
  const x = respButton(draft);
  if (!x) return buildButtonsPanel({ draft });

  const r = x.response;
  const mode = r.mode;
  const info = RESPONSE_MODES[mode];

  const head = header(`Resposta do botão ${draft.btnCursor + 1}`, {
    intro: `Bloco ${draft.cursor + 1}  ·  ${buttonName(x)}\n-# O que aparece quando alguém clica neste botão.`,
  });
  const back = row(btn("msg:go:btns", "Voltar aos botões"), btn("msg:rsp:prev", "Ver resposta").setDisabled(mode === "none"));

  // Botão de link só abre o endereço
  if (x.url) {
    return [head, box().addTextDisplayComponents(text("Este botão tem link, então ele abre o endereço e não envia resposta.\n-# Edite o botão e deixe o link vazio para configurar uma resposta.")), back];
  }

  // O tipo de resposta entra no próprio cabeçalho (economiza um container: limite de 5 por tela)
  const tipo = head
    .addTextDisplayComponents(
      text(
        [
          `### Tipo de resposta  \`${info.label}\``,
          mode === "none" ? "-# Sem resposta, o clique no botão não faz nada." : `-# ${info.desc}.`,
          ...(mode === "none" ? [] : [`**Quem vê**  ${r.hidden ? "`só quem clicou`" : "`todos no canal`"}`]),
        ].join("\n")
      )
    )
    .addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId("msg:rsp:mode")
          .setPlaceholder("Escolha o tipo de resposta")
          .addOptions(Object.entries(RESPONSE_MODES).map(([value, i]) => ({ label: i.label, description: i.desc, value, default: mode === value })))
      ),
      ...(mode === "none"
        ? []
        : [row(r.hidden ? btn("msg:rsp:hidden", "Só quem clicou vê: sim", ButtonStyle.Success) : btn("msg:rsp:hidden", "Só quem clicou vê: não"))])
    );

  if (mode === "none") return [head, back];

  // ----- conteúdo -----
  const lines = ["### Conteúdo"];
  if (mode === "embed") lines.push(`**Título**  ${r.title.trim() ? clip(r.title, 80) : "`vazio`"}`);
  lines.push(r.text.trim() ? quote(r.text, 400) : "-# Nenhum texto.");
  if (mode === "embed") lines.push(`**Rodapé**  ${r.footer.trim() ? clip(r.footer, 80) : "`vazio`"}`);
  lines.push(`-# ${num(r.text.length)} de ${num(maxRespText(mode))} caracteres.${mode === "v2" ? " [separador], [separador_largo] e [imagem] funcionam aqui." : ""}`);

  const anyText = Boolean(r.text.trim() || r.title.trim() || r.footer.trim());
  const conteudo = box()
    .addTextDisplayComponents(text(lines.join("\n")))
    .addActionRowComponents(
      row(
        btn("msg:rsp:txt", mode === "embed" ? "Editar título e texto" : "Editar texto", ButtonStyle.Primary),
        btn("msg:rsp:xtxt", "Limpar texto", ButtonStyle.Danger).setDisabled(!anyText)
      )
    );

  // ----- mídia -----
  const midia = box()
    .addTextDisplayComponents(
      text(
        mode === "text"
          ? `### Imagem  ${respSourceTag(r.image)}\n-# Arquivo enviado vai como anexo. Com link, o Discord mostra a prévia do endereço.`
          : `### Imagem e miniatura\n**Imagem**  ${respSourceTag(r.image)}  ·  **Miniatura**  ${respSourceTag(r.thumb)}\n-# ${
              mode === "embed" ? "A miniatura fica no canto da embed e precisa de texto ou título." : "A miniatura fica ao lado do primeiro trecho de texto."
            }`
      )
    )
    .addActionRowComponents(
      row(
        btn("msg:rsp:img", r.image ? "Trocar imagem" : "Definir imagem", ButtonStyle.Primary),
        btn("msg:rsp:ximg", "Remover imagem", ButtonStyle.Danger).setDisabled(!r.image),
        ...(mode === "text"
          ? []
          : [
              btn("msg:rsp:thumb", r.thumb ? "Trocar miniatura" : "Definir miniatura", ButtonStyle.Primary),
              btn("msg:rsp:xthumb", "Remover miniatura", ButtonStyle.Danger).setDisabled(!r.thumb),
            ])
      )
    );

  // ----- cor (embed e caixa V2) -----
  const cor =
    mode === "text"
      ? null
      : box()
          .addTextDisplayComponents(text(`### Cor ${mode === "embed" ? "da embed" : "da caixa"}  \`${colorLabel(r.color)}\`\n-# Barra de cor na lateral.`))
          .addActionRowComponents(
            row(
              new StringSelectMenuBuilder()
                .setCustomId("msg:rsp:color")
                .setPlaceholder("Selecione a cor da barra")
                .addOptions(colorOptions(r.color))
            )
          );

  // ----- botões da resposta -----
  const botoes = box()
    .addTextDisplayComponents(
      text(
        [
          `### Botões da resposta  (${r.buttons.length} de ${LIMITS.respButtons})`,
          r.buttons.length ? r.buttons.map((y, i) => `**${i + 1}**  ${y.label ? clip(y.label, 40) : "só emoji"}`).join("\n") : "-# Nenhum botão na resposta.",
        ].join("\n")
      )
    )
    .addActionRowComponents(row(btn("msg:go:rbtns", "Gerenciar botões", ButtonStyle.Primary)));

  return [head, conteudo, midia, ...(cor ? [cor] : []), botoes, back];
}

// Botões de link dentro da resposta
function buildResponseButtonsPanel({ draft }) {
  const x = respButton(draft);
  if (!x) return buildButtonsPanel({ draft });
  const r = x.response;

  const head = header("Botões da resposta", {
    intro: `Botão ${draft.btnCursor + 1} do bloco ${draft.cursor + 1}\n-# Aparecem embaixo da resposta. Aqui só cabe botão de link.`,
  });

  const lines = r.buttons.length
    ? r.buttons.map((y, i) => `**${i + 1}**  ${y.label ? clip(y.label, 40) : "só emoji"}  \`${clip(y.url, 40)}\``)
    : ["-# Nenhum botão na resposta."];

  const lista = box()
    .addTextDisplayComponents(text([`### Botões  (${r.buttons.length} de ${LIMITS.respButtons})`, ...lines].join("\n")))
    .addActionRowComponents(
      ...r.buttons.map((_, i) => row(btn(`msg:rbtn:edit:${i}`, `Editar botão ${i + 1}`), iconBtn(`msg:rbtn:del:${i}`, E.trash, ButtonStyle.Danger))),
      row(iconBtn("msg:rbtn:add", E.more, ButtonStyle.Success).setDisabled(r.buttons.length >= LIMITS.respButtons))
    );

  return [head, lista, row(btn("msg:go:resp", "Voltar à resposta"))];
}

// ---------- áudio ----------

function buildAudioPanel({ draft }) {
  const has = Boolean(draft.audio.source);

  const estado = box()
    .addTextDisplayComponents(
      text(
        [
          "### Arquivo de áudio",
          `**Arquivo**  ${has ? `\`${clip(draft.audio.name ?? "arquivo", 60)}\`` : "`nenhum`"}`,
          "-# Formatos: MP3, WAV, M4A, OGG ou vídeo (MP4, MOV, WEBM), até 8 MB.",
          "-# Vai como anexo, em uma mensagem logo depois da principal. Se não houver nenhum bloco com conteúdo, só o áudio é enviado.",
        ].join("\n")
      )
    )
    .addActionRowComponents(
      row(btn("msg:aud:set", has ? "Trocar arquivo" : "Enviar arquivo", ButtonStyle.Primary), btn("msg:aud:clear", "Remover áudio", ButtonStyle.Danger).setDisabled(!has))
    );

  return [header("Áudio"), estado, row(btn("msg:go:home", "Voltar"))];
}

// ---------- envio ----------

function buildSendPanel({ guild, draft, report }) {
  const valid = draft.channelId && guild.channels.cache.has(draft.channelId);
  const picker = new ChannelSelectMenuBuilder()
    .setCustomId("msg:send:channel")
    .setPlaceholder("Escolha o canal de destino")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);
  if (valid) picker.setDefaultChannels(draft.channelId);

  const destino = box()
    .addTextDisplayComponents(
      text(
        draft.editTarget
          ? `### Destino\n-# Você está editando uma mensagem já enviada. Salvar troca o conteúdo dela (o áudio não é reenviado).\n**Mensagem**  [abrir](https://discord.com/channels/${guild.id}/${draft.editTarget.channelId}/${draft.editTarget.messageId})  em <#${draft.editTarget.channelId}>`
          : `### Destino\n-# Onde a mensagem será publicada.\n**Canal**  ${valid ? `<#${draft.channelId}>` : "`não escolhido`"}`
      )
    );
  if (!draft.editTarget) destino.addActionRowComponents(row(picker));
  else destino.addActionRowComponents(row(btn("msg:edit:stop", "Parar de editar e criar nova")));

  const situacao = box()
    .addTextDisplayComponents(
      text(
        [
          "### Situação",
          `**Blocos com conteúdo**  \`${report.visualBlocks}\`  ·  **Componentes**  \`${report.count} de ${LIMITS.components}\``,
          `**Áudio**  ${report.audio ? "`anexado`" : "`nenhum`"}`,
          ...(report.problems.length ? report.problems.map((p) => `-# ${p}`) : ["-# Tudo certo para publicar."]),
          ...report.warnings.map((w) => `-# ${w}`),
        ].join("\n")
      )
    )
    .addActionRowComponents(
      row(
        btn("msg:send:go", draft.editTarget ? "Salvar edição" : "Publicar agora", ButtonStyle.Success).setDisabled(!report.ready || (!valid && !draft.editTarget)),
        btn("msg:prev", "Ver prévia"),
        btn("msg:send:reset", "Limpar rascunho", ButtonStyle.Danger)
      )
    );

  return [header("Envio"), destino, situacao, row(btn("msg:go:home", "Voltar"))];
}

function buildResetConfirm() {
  return [
    header("Limpar rascunho"),
    box().addTextDisplayComponents(
      text("### Tem certeza?\n-# Todos os blocos, imagens e o áudio do seu rascunho serão apagados. As mensagens já publicadas não mudam.")
    ),
    row(btn("msg:send:reset_ok", "Limpar tudo", ButtonStyle.Danger), btn("msg:go:send", "Cancelar")),
  ];
}

const VIEWS = {
  home: buildOverview,
  content: buildContent,
  blocks: buildBlocks,
  text: buildTextPanel,
  media: buildMediaPanel,
  look: buildLookPanel,
  btns: buildButtonsPanel,
  resp: buildResponsePanel,
  rbtns: buildResponseButtonsPanel,
  audio: buildAudioPanel,
  send: buildSendPanel,
  reset: buildResetConfirm,
  editpick: buildEditPick,
};

// Visões que precisam do relatório de renderização (limites e problemas)
const NEEDS_REPORT = new Set(["home", "send"]);

function buildView(view, ctx) {
  const components = (VIEWS[view] ?? VIEWS.home)(ctx);
  // Aviso curto logo abaixo do cabeçalho
  if (ctx.note) components.splice(1, 0, box().addTextDisplayComponents(text(ctx.note)));
  return components;
}

module.exports = { buildMessageHome, buildView, buildNotice: notice, NEEDS_REPORT, VIEWS };
