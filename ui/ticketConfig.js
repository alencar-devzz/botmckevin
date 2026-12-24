const { addCollapsible } = require("../utils/collapsible");
const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  ActionRowBuilder,
} = require("discord.js");
const { crumbLine, NO_CRUMB } = require("./breadcrumb");
const {
  FIELDS: STAFF_FIELDS,
  GROUPS: STAFF_GROUPS,
  TOGGLES: STAFF_TOGGLES,
  OPTION_TOGGLES,
  OPTION_NAMES,
  SUBTABS: STAFF_SUBTABS,
  MENTION_FORMATS,
  COLOR_LABELS: STAFF_COLOR_LABELS,
} = require("../utils/ticketStaff");
const { usesImageToken } = require("../utils/ticketTemplate");
const {
  MAX_OPTIONS,
  MAX_IMAGES,
  MAX_PANELS,
  BUTTON_STYLES,
  COLOR_PRESETS,
  PANEL_FORMATS,
  ARCHIVE_OPTIONS,
  DEFAULTS,
  colorName,
  optionEmoji,
} = require("../utils/ticketSettings");

// ---------------------------------------------------------------------------
// TELAS DO /menu > Moderação > Tickets
//
// Estilo: o caminho é sempre Painel › Funções › Moderação › Tickets › ... As telas principais (Visão geral,
// Estrutura, Automações e Publicação) têm o cabeçalho com ícone de ticket, nome do painel, liga/desliga no canto
// e o seletor de seções. As subtelas têm só título, caminho e uma linha de resumo. Cada bloco de configuração
// fica no seu container: título em destaque, descrição em cinza (-#) e um botão só com ícone à direita.
//
// Os ids dos componentes (tcfg_*) são os mesmos de sempre: os handlers não precisam saber do visual.
// O "Voltar" fica numa linha própria fora dos containers (junto do botão de atualizar).
// ---------------------------------------------------------------------------

const EMOJI = {
  edit: { name: "pencil", id: "1584703251796861101" },
  gallery: { name: "image", id: "1584702751332630629" },
  pencil3: { name: "pencil", id: "1584703251796861101" },
  brush: { name: "pallet", id: "1584707401330860152" },
  up: { name: "up", id: "1584705202215461015" },
  down: { name: "down", id: "1584705204446568620" },
  left: { name: "return1", id: "1585448038199988317" },
  right: { name: "next", id: "1585394387024617646" },
  gear: { name: "settings", id: "1584707394238156831" },
  send: { name: "send", id: "1584703531645149194" },
  back: { name: "return", id: "1585448038199988317" },
  reload: { name: "reload", id: "1584704506061656104" },
  lupa: { name: "search", id: "1584703724503306360" },
  trash: { name: "trash", id: "1584707396855664860" },
  more: { name: "more", id: "1584706072973938729" },
  touch: { name: "interaction", id: "1584703034968252578" },
  on: { name: "on", id: "1584704369755033760" },
  off: { name: "off", id: "1584704367964192848" },
};

// Ícones dos marcadores das listas de texto (mesma família dos ícones dos botões)
const mark = (emoji) => `<:${emoji.name}:${emoji.id}>`;
const BULLET = {
  open: mark(EMOJI.touch),
  structure: "<:hashtag:1584707387447578665>",
  team: "<:member:1584707391277244617>",
  publish: mark(EMOJI.send),
};

// Caminho dos tickets: Painel › Funções › Moderação › Tickets › ... (só o último item fica em negrito)
const BASE_TRAIL = ["Moderação", "Tickets"];
const crumb = (...trail) => crumbLine([...BASE_TRAIL, ...trail.flat()]);

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));

// Texto curto e seguro para mostrar dentro de `crase`
function short(value, max = 45) {
  if (value == null) return "Não definido";
  if (value === "") return "Vazio (sem texto)";
  const clean = String(value).replaceAll("`", "'").replaceAll("\n", " ");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

// Nome sem símbolos de formatação (para caminho e títulos)
const plain = (value, max = 40) => {
  const s = String(value ?? "")
    .replace(/[*_~`|>\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s || "Painel";
};

const rolesText = (ids) => (ids.length ? ids.map((id) => `<@&${id}>`).join(" ") : "`Nenhum`");
const yesNo = (value) => (value ? "sim" : "não");
const onOff = (value) => (value ? "ativado" : "desativado");
const modeLabel = (panel) => (panel.mode === "button" ? "Botão" : "Select menu");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- peças ----------

const box = () => new ContainerBuilder();
const sep = () => new SeparatorBuilder();

function iconButton(customId, emoji, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new ButtonBuilder().setCustomId(customId).setEmoji({ ...emoji }).setStyle(style).setDisabled(disabled);
}

function labelButton(customId, label, { style = ButtonStyle.Secondary, disabled = false, emoji = null } = {}) {
  const b = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);
  if (emoji) b.setEmoji({ ...emoji });
  return b;
}

// Linha de configuração: texto à esquerda, botão só com ícone à direita
function row(lines, customId, { emoji = EMOJI.gear, style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new SectionBuilder()
    .addTextDisplayComponents(text(lines.join("\n")))
    .setButtonAccessory(iconButton(customId, emoji, { style, disabled }));
}

// Linha "Restaurar padrão": texto à esquerda e, à direita, só o ícone reload2 em vermelho
function restoreRow(customId, { disabled = false } = {}) {
  return row(["**Restaurar padrão**"], customId, { emoji: EMOJI.reload, style: ButtonStyle.Danger, disabled });
}

// Linha de liga/desliga: o ícone à direita mostra o estado atual
function switchRow(lines, customId, on, { disabled = false } = {}) {
  return new SectionBuilder()
    .addTextDisplayComponents(text(lines.join("\n")))
    .setButtonAccessory(iconButton(customId, on ? EMOJI.on : EMOJI.off, { disabled }));
}

// Linha com botão de texto (ações que pedem uma palavra: Criar, Adicionar...)
function actionRow(lines, customId, label, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new SectionBuilder()
    .addTextDisplayComponents(text(lines.join("\n")))
    .setButtonAccessory(labelButton(customId, label, { style, disabled }));
}

// Container com título (###) e descrição (-#) em um só texto
function block(title, hint, ...children) {
  const c = box();
  if (title) c.addTextDisplayComponents(text(hint ? `### ${title}\n-# ${hint}` : `### ${title}`));
  for (const child of children) {
    if (child instanceof SectionBuilder) c.addSectionComponents(child);
    else if (child instanceof ActionRowBuilder) c.addActionRowComponents(child);
    else if (child instanceof SeparatorBuilder) c.addSeparatorComponents(child);
    else if (child instanceof TextDisplayBuilder) c.addTextDisplayComponents(child);
  }
  return c;
}

const inRow = (...components) => new ActionRowBuilder().addComponents(...components);

// Linha de navegação fora dos containers: voltar + atualizar
function navRow(backId) {
  return inRow(labelButton(backId, "Voltar"));
}

// ---------- cabeçalho com seletor de seções ----------

// Seção "pai" de cada tela (as subtelas do Painel staff e do Ticket interno ficam sob a seção principal)
const PARENT = {
  opcoes_remover: "opcoes",
  imagens_painel: "aparencia",
  imagens_interno: "interno",
  interno_exibicao: "interno",
  interno_botoes: "interno",
  painel_visual: "aparencia",
  ...Object.fromEntries(Object.keys(STAFF_SUBTABS).map((key) => [key, "painelstaff"])),
};

// Grupos do seletor principal: cada um abre a primeira aba e mostra um segundo seletor com as outras abas
const GROUPS = {
  publico: {
    label: "Painel público",
    description: "Aparência, abertura, opções e publicação.",
    tabs: ["aparencia", "abertura", "opcoes", "publicacao"],
  },
  atendimento: {
    label: "Atendimento",
    description: "Ticket interno, equipe, regras e limites.",
    tabs: ["interno", "cargos", "regras"],
  },
  automacoes: {
    label: "Automações",
    description: "Reivindicação, painel staff e mensagens do sistema.",
    tabs: ["reivindicacao", "painelstaff", "sucesso"],
  },
};

const GROUP_OF = Object.fromEntries(Object.entries(GROUPS).flatMap(([group, g]) => g.tabs.map((tab) => [tab, group])));

const tabInfo = (panel, tab) =>
  ({
    aparencia: ["Aparência", "Textos, cor e imagens do painel."],
    abertura: ["Abertura", "Select menu ou botão."],
    opcoes: [panel.mode === "button" ? "Conteúdo do ticket" : "Opções do menu", "Motivos de atendimento."],
    publicacao: ["Publicação", "Canal e mensagens enviadas."],
    interno: ["Ticket interno", "Textos, canal e arquivamento."],
    cargos: ["Equipe e cargos", "Quem atende e quem é marcado."],
    regras: ["Regras e limites", "Limite, motivo e confirmação."],
    reivindicacao: ["Reivindicação", "Assumir tickets."],
    painelstaff: ["Painel staff", "Botão do ticket assumido."],
    sucesso: ["Mensagens do sistema", "Abrir, finalizar e limite."],
  })[tab];

const AREA = {
  canais: "estrutura", cargos: "estrutura", opcoes: "estrutura", opcoes_remover: "estrutura",
  reivindicacao: "automacoes", painelstaff: "automacoes", regras: "automacoes",
  aparencia: "publicacao", imagens_painel: "publicacao", imagens_interno: "publicacao", abertura: "publicacao",
  interno: "publicacao", interno_exibicao: "publicacao", interno_botoes: "publicacao", painel_visual: "publicacao", sucesso: "publicacao", gerenciar: "geral",
  ...Object.fromEntries(Object.keys(STAFF_SUBTABS).map((key) => [key, "automacoes"])),
};

function sectionOptions(panel, current) {
  const active = AREA[current] ?? current;
  return [
    ["geral", "Visão geral", "Estado e gerenciamento"],
    ["estrutura", "Estrutura", "Canais, equipe e categorias"],
    ["automacoes", "Automações", "Atendimento e fechamento"],
    ["publicacao", "Publicação", "Painel público e aparência"],
  ].map(([value, label, description]) => ({ value, label, description, default: value === active }));
}

// Segundo seletor (abas do grupo atual), só nas telas que pertencem a um grupo
let showTabs = true; // desligado só quando a tela estoura o limite de componentes do Discord
function tabOptions(panel, current) {
  if (!showTabs) return null;
  const parent = PARENT[current] ?? current;
  const group = GROUPS[GROUP_OF[parent]];
  if (!group) return null;
  return group.tabs.map((value) => {
    const [label, description] = tabInfo(panel, value);
    return { value, label, description, default: value === parent };
  });
}

// Telas principais (as do seletor de seções): título com o ícone de ticket e o liga/desliga do painel no
// canto, caminho, separador e o seletor. As demais telas (subtelas) têm só título, caminho e um resumo.
const MAIN_SCREENS = new Set(["geral", "estrutura", "automacoes", "publicacao"]);
const MAIN_DESC = {
  geral: "Estado e gerenciamento deste painel.",
  estrutura: "Canais, equipe e categorias.",
  automacoes: "Atendimento e fechamento.",
  publicacao: "Painel público e aparência.",
};

// trail = caminho depois do nome do painel (ex.: ["Atendimento"]). O último item vira o título da subtela.
// summary = linha de resumo abaixo do separador (só nas subtelas), com os valores em **negrito**
function header(panel, current, trail = [], summary = null) {
  const name = plain(panel.name, 50);

  if (!MAIN_SCREENS.has(current)) {
    const title = trail.length ? trail[trail.length - 1] : name;
    const head = box().addTextDisplayComponents(text(`### ${title}\n${crumb(name, ...trail)}`));
    if (summary) head.addSeparatorComponents(sep()).addTextDisplayComponents(text(summary));
    return head;
  }

  const title = new SectionBuilder()
    .addTextDisplayComponents(text(`### ${name}\n${crumb(name)}\n-# ${MAIN_DESC[current]}`))
    .setButtonAccessory(iconButton(`tcfg_g_enabled:${panel.id}:${current}`, panel.enabled ? EMOJI.on : EMOJI.off));
  const select = new StringSelectMenuBuilder()
    .setCustomId(`tcfg_sect:${panel.id}`)
    .setPlaceholder("Escolha o que configurar")
    .addOptions(sectionOptions(panel, current));
  return box().addSectionComponents(title).addSeparatorComponents(sep()).addActionRowComponents(inRow(select));
}

// ---------- setas para alternar entre as seções (igual ao /mensagem) ----------

const SECTION_ORDER = [
  "geral",
  "aparencia",
  "abertura",
  "opcoes",
  "publicacao",
  "interno",
  "cargos",
  "regras",
  "reivindicacao",
  "painelstaff",
  "sucesso",
  "gerenciar",
];

// Qual prévia cada tela mostra (só as telas onde se editam textos, imagens e cores)
const PREVIEW_OF = {
  aparencia: ["panel", "Prévia do painel", "Veja como os membros enxergam o painel."],
  abertura: ["panel", "Prévia do painel", "Veja como os membros enxergam o painel."],
  opcoes: ["panel", "Prévia do painel", "Veja como os membros enxergam o painel."],
  interno: ["interno", "Prévia do ticket", "Veja como fica a mensagem dentro do tópico."],
  reivindicacao: ["claimed", "Prévia do ticket assumido", "Veja a mensagem enviada quando a equipe assume."],
  sucesso: ["system", "Prévia das mensagens", "Veja a confirmação, o aviso de finalizar e o de limite."],
};

// Separadores do rodapé (em volta das setas e da prévia): nunca são removidos para caber no limite
const FOOTER_SEPS = new WeakSet();
const footerSep = () => {
  const separator = sep();
  FOOTER_SEPS.add(separator);
  return separator;
};

// Rodapé no estilo do /mensagem, dentro do último container da tela:
// setas (seção anterior / próxima) e, logo abaixo, o botão de prévia
function addSectionFooter(blocks, panel, current, { arrows = true, preview = true } = {}) {
  const parent = PARENT[current] ?? current;
  const at = SECTION_ORDER.indexOf(parent);
  const container = blocks.length >= 2 ? blocks[blocks.length - 2] : null;
  if (at < 0 || !(container instanceof ContainerBuilder)) return blocks;

  if (arrows) {
    const prev = SECTION_ORDER[at - 1];
    const next = SECTION_ORDER[at + 1];
    container.addSeparatorComponents(footerSep());
    container.addActionRowComponents(
      inRow(
        iconButton(`tcfg_go:${panel.id}:${prev ?? SECTION_ORDER[at]}:l`, EMOJI.left, { disabled: !prev }),
        iconButton(`tcfg_go:${panel.id}:${next ?? SECTION_ORDER[at]}:r`, EMOJI.right, { disabled: !next }).setLabel("Próximo")
      )
    );
  }

  const info = PREVIEW_OF[parent];
  if (preview && info) {
    const [kind, title, hint] = info;
    container.addSeparatorComponents(footerSep());
    container.addSectionComponents(row([`**${title}**`, `-# ${hint}`], `tcfg_prev:${panel.id}:${kind}`, { emoji: EMOJI.lupa }));
  }
  return blocks;
}

const tokensLine = () => "Textos livres (** **, # etc.).";

function stateText(panel) {
  if (!panel.enabled) return "Desativado";
  return panel.sent.length ? "Ativo" : "Ativo, ainda não enviado";
}

// ---------- Lista de painéis ----------

function buildTicketHome({ panels, openByPanel = {}, enabled = true }) {
  const title = new SectionBuilder()
    .addTextDisplayComponents(text(`### Painéis de tickets\n${crumb()}`))
    .setButtonAccessory(iconButton("tcfg_master", enabled ? EMOJI.on : EMOJI.off));

  const head = box()
    .addSectionComponents(title)
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(
        [
          `**${panels.length} painel(is)** · atendimento, categorias e publicação separados por painel.`,
          enabled ? null : "-# Sistema desativado: ninguém consegue abrir tickets agora.",
        ]
          .filter(Boolean)
          .join("\n")
      )
    );

  const list = box().addSectionComponents(
    actionRow(
      ["### Seus painéis", "-# Escolha um painel ou crie uma nova central de atendimento."],
      "tcfg_new",
      "Criar",
      { style: ButtonStyle.Success, disabled: panels.length >= MAX_PANELS }
    )
  );

  if (!panels.length) {
    list.addTextDisplayComponents(text("*Nenhum painel por aqui ainda. Toque em Criar para começar.*"));
  } else {
    list.addActionRowComponents(
      inRow(
        new StringSelectMenuBuilder()
          .setCustomId("tcfg_pick")
          .setPlaceholder("Escolha um painel para gerenciar…")
          .addOptions(
            panels.slice(0, 25).map((p) => {
              const categories = p.mode === "select" ? `${p.options.length} categoria(s)` : "sem categoria(s)";
              const base = p.ticketChannelId ? "com canal-base" : "sem canal-base";
              return {
                label: plain(p.name, 100),
                description: `${p.enabled ? "Ativado" : "Desativado"} · ${categories} · ${base}`.slice(0, 100),
                value: p.id,
              };
            })
          )
      )
    );
  }

  return [head, list, navRow("back_moderacao", "tcfg_home")];
}

// ---------- Visão geral do painel ----------

function buildPanelManager({ panel, open = 0 }) {
  const sentText = panel.sent.length
    ? panel.sent.slice(0, 4).map((r) => `<#${r.channelId}>`).join(" ")
    : null;

  const aberturaText =
    panel.mode === "select"
      ? `select menu · ${plural(panel.options.length, "opção", "opções")}`
      : `botão \`${short(panel.buttonLabel, 25)}\``;

  let hint;
  if (!panel.sent.length) hint = "Publique o painel em um canal para os membros começarem a abrir tickets.";
  else if (!panel.enabled) hint = "Painel desativado: continua visível, mas ninguém consegue abrir tickets.";
  else hint = "Tudo certo: o painel está ativo e publicado.";

  const state = block(
    "Estado do painel",
    null,
    text(
      [
        `- **Atendimento** · ${panel.enabled ? `ativo · ${plural(open, "ticket aberto", "tickets abertos")} agora` : "desativado"}`,
        `- ${BULLET.open} **Abertura** · ${aberturaText}`,
        `- ${BULLET.structure} **Estrutura** · tópicos ${panel.ticketChannelId ? `em <#${panel.ticketChannelId}>` : "no canal do painel"}`,
        `- ${BULLET.team} **Equipe** · ${panel.attendRoles.length} cargo(s) · ${panel.mentionRoles.length} marcado(s) ao abrir`,
        `- ${BULLET.publish} **Publicação** · ${sentText ?? "pendente"}`,
        `-# ${hint}`,
      ].join("\n")
    )
  );

  const manage = block(
    "Gerenciamento",
    "Renomeie ou exclua esta central.",
    inRow(
      new StringSelectMenuBuilder()
        .setCustomId(`tcfg_manage_sel:${panel.id}`)
        .setPlaceholder("Gerenciar o painel…")
        .addOptions(
          { label: "Renomear painel", description: "Alterar o nome desta configuração", value: "rename" },
          { label: "Excluir painel", description: "Remove a configuração e a publicação", value: "delete" }
        )
    )
  );

  return [header(panel, "geral"), state, manage, navRow("tcfg_home")];
}

// ---------- Aparência ----------

function buildSecAparencia(panel) {
  const content = block(
    "Painel público",
    "O que os membros veem na mensagem do painel.",
    row(
      [
        "**Textos**",
        `-# Título · \`${short(panel.title)}\``,
        `-# Descrição · \`${short(panel.description)}\``,
        `-# Rodapé · \`${short(panel.footer)}\``,
      ],
      `tcfg_a_text:${panel.id}`,
      { emoji: EMOJI.pencil3 }
    ),
    row(["**Cor**", `-# Barra lateral · ${colorName(panel.color)}`], `tcfg_a_color:${panel.id}`, { emoji: EMOJI.brush }),
    row(
      [
        "**Imagens**",
        `-# Até ${MAX_IMAGES}, por arquivo ou link · ${panel.panelSources.length ? `${panel.panelSources.length} definida(s)` : "nenhuma"}`,
      ],
      `tcfg_a_images:${panel.id}`,
      { emoji: EMOJI.gallery }
    ),
    switchRow(
      ["**Informações automáticas**", "-# Mostra como funciona e a lista de categorias no painel."],
      `tcfg_a_info:${panel.id}`,
      panel.showInfo
    )
  );

  return [header(panel, "aparencia", ["Aparência"], `Cor **${colorName(panel.color).toLowerCase()}** · imagens **${panel.panelSources.length}** · informações automáticas **${panel.showInfo ? "ligadas" : "desligadas"}**.`), content, navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:aparencia`)];
}

// ---------- Imagens (painel público e ticket interno) ----------
// Tela própria: imagens principais (acima ou abaixo do texto) e imagem de canto (miniatura), no estilo do /mensagem

const sourceTag = (source) => (!source ? "`vazia`" : String(source).startsWith("db:") ? "`arquivo enviado`" : "`link`");

function buildImagesScreen(panel, scope) {
  const isPanel = scope === "panel";
  const sources = isPanel ? panel.panelSources : panel.internalSources;
  const pos = isPanel ? panel.panelImagesPos : panel.internalImagesPos;
  const thumb = isPanel ? panel.panelThumb : panel.internalThumb;
  const above = pos === "above";
  const tokens = isPanel
    ? usesImageToken(panel.title, panel.description, panel.footer)
    : usesImageToken(panel.internalHeading, panel.internalMessage, ...panel.options.flatMap((o) => [o.title, o.message]));
  const locked = tokens;
  const has = sources.length > 0;

  const posNote = tokens
    ? "Os textos usam {imagem}, então as imagens ficam onde você colocou o marcador."
    : `Hoje ficam **${above ? "acima" : "abaixo"} do texto**. Setas movem, a lixeira remove todas.`;

  const main = block(
    null,
    null,
    row(
      [
        `**Imagens**  ${has ? `\`${sources.length} definida(s)\`` : "`vazia`"}`,
        `-# ${posNote}`,
        `-# Até ${MAX_IMAGES}, por arquivo ou link (png, jpg, gif ou webp).`,
      ],
      `tcfg_im:${panel.id}:${scope}_main`,
      { emoji: EMOJI.gallery, style: ButtonStyle.Primary }
    ),
    inRow(
      iconButton(`tcfg_im:${panel.id}:${scope}_up`, EMOJI.up, { disabled: !has || locked || above }),
      iconButton(`tcfg_im:${panel.id}:${scope}_down`, EMOJI.down, { disabled: !has || locked || !above }),
      iconButton(`tcfg_im:${panel.id}:${scope}_clear`, EMOJI.trash, { style: ButtonStyle.Danger, disabled: !has })
    )
  );

  const cornerHint = isPanel
    ? "Fica ao lado do título e da descrição do painel."
    : "Fica no canto da mensagem do ticket, no lugar do avatar de quem abriu.";
  const corner = block(
    null,
    null,
    row(
      [`**Imagem de canto**  ${sourceTag(thumb)}`, `-# ${cornerHint}`, "-# Um arquivo ou link (png, jpg, gif ou webp)."],
      `tcfg_im:${panel.id}:${scope}_thumb`,
      { emoji: EMOJI.gallery, style: ButtonStyle.Primary }
    )
  );
  if (thumb) corner.addActionRowComponents(inRow(iconButton(`tcfg_im:${panel.id}:${scope}_xthumb`, EMOJI.trash, { style: ButtonStyle.Danger })));

  const section = isPanel ? "aparencia" : "interno";
  const current = isPanel ? "imagens_painel" : "imagens_interno";
  return [
    header(
      panel,
      current,
      [isPanel ? "Editor" : "Boas-vindas", "Imagens"],
      `Imagens **${sources.length}** · imagem de canto **${thumb ? "sim" : "não"}**.`
    ),
    main,
    corner,
    navRow(`tcfg_back:${panel.id}:${section}`),
  ];
}

const buildSecImagensPainel = (panel) => buildImagesScreen(panel, "panel");
const buildSecImagensInterno = (panel) => buildImagesScreen(panel, "internal");

// ---------- Abertura ----------

function buildSecAbertura(panel) {
  const modeSelect = new StringSelectMenuBuilder()
    .setCustomId(`tcfg_m_mode:${panel.id}`)
    .setPlaceholder("Como o ticket será aberto?")
    .addOptions(
      {
        label: "Select menu com opções",
        description: "O membro escolhe uma categoria na lista.",
        value: "select",
        default: panel.mode !== "button",
      },
      {
        label: "Botão",
        description: "Um clique abre o ticket.",
        value: "button",
        default: panel.mode === "button",
      }
    );

  const mode = block(
    "Tipo de abertura",
    `Atual · ${modeLabel(panel).toLowerCase()}. Select menu deixa o membro escolher uma categoria; botão abre com um clique.`,
    inRow(modeSelect)
  );

  const detail =
    panel.mode === "button"
      ? block(
          "Botão",
          null,
          row(
            ["**Aparência do botão**", `-# Texto · \`${short(panel.buttonLabel, 30)}\``, `-# Cor · ${BUTTON_STYLES[panel.buttonStyle]}`],
            `tcfg_m_btn:${panel.id}`,
            { emoji: EMOJI.brush }
          )
        )
      : block(
          "Select menu",
          null,
          row(["**Texto do menu**", `-# Placeholder · \`${short(panel.placeholder, 40)}\``], `tcfg_m_ph:${panel.id}`, {
            emoji: EMOJI.edit,
          })
        );

  return [header(panel, "abertura", ["Abertura"], `Abertura por **${panel.mode === "button" ? "botão" : "select menu"}**.`), mode, detail, navRow(`tcfg_go:${panel.id}:aparencia`, `tcfg_go:${panel.id}:abertura`)];
}

// ---------- Opções do menu (ou conteúdo do ticket, no modo botão) ----------

const optionSelectItem = (o) => {
  const entry = { label: o.label.slice(0, 100), value: o.key };
  if (o.description) entry.description = o.description.slice(0, 100);
  const emoji = optionEmoji(o);
  if (emoji) entry.emoji = emoji;
  return entry;
};

function buildSecOpcoes(panel) {
  // Modo botão: um único "tipo" de ticket
  if (panel.mode === "button") {
    const opt = panel.options[0];
    const content = block(
      "Conteúdo do ticket",
      "Aberto pelo botão: um único tipo de atendimento.",
      row(
        [
          "**Mensagem do ticket**",
          `-# Nome · \`${short(opt.label)}\``,
          `-# Título no ticket · \`${short(opt.title)}\``,
          `-# Mensagem · \`${short(opt.message ?? "Usa a mensagem padrão", 60)}\``,
        ],
        `tcfg_o_edit:${panel.id}:${opt.key}`,
        { emoji: EMOJI.pencil3 }
      )
    );
    return [
      header(panel, "opcoes", ["Categorias"], "Sem categorias · o ticket abre direto pelo botão."),
      content,
      navRow(`tcfg_go:${panel.id}:estrutura`, `tcfg_go:${panel.id}:opcoes`),
    ];
  }

  const list = box()
    .addSectionComponents(
      actionRow(
        ["### Motivos de atendimento", "-# Organize as opções e as permissões de cada categoria."],
        `tcfg_o_add:${panel.id}`,
        "Adicionar",
        { style: ButtonStyle.Success, disabled: panel.options.length >= MAX_OPTIONS }
      )
    )
    .addTextDisplayComponents(
      text(
        panel.options
          .map(
            (o, i) =>
              `${i + 1}. ${optionEmoji(o) ? `${o.emoji.trim()} ` : ""}**${short(o.label, 30)}**${o.description ? ` · ${short(o.description, 40)}` : ""}`
          )
          .join("\n")
      )
    )
    .addActionRowComponents(
      inRow(
        new StringSelectMenuBuilder()
          .setCustomId(`tcfg_o_pick:${panel.id}`)
          .setPlaceholder("Editar uma opção…")
          .addOptions(panel.options.slice(0, 25).map(optionSelectItem))
      )
    )
    .addSectionComponents(
      row(["**Remover opções**", "-# Escolha várias para remover de uma vez."], `tcfg_go:${panel.id}:opcoes_remover`, {
        emoji: EMOJI.trash,
        style: ButtonStyle.Danger,
        disabled: panel.options.length <= 1,
      })
    );

  return [
    header(
      panel,
      "opcoes",
      ["Categorias"],
      `**${panel.options.length}** categoria(s) · limite de ${MAX_OPTIONS} por painel.`
    ),
    list,
    navRow(`tcfg_go:${panel.id}:estrutura`, `tcfg_go:${panel.id}:opcoes`),
  ];
}

function buildSecOpcoesRemover(panel) {
  const content = block(
    "Remover opções",
    "A remoção acontece assim que você escolher. O painel precisa manter pelo menos uma opção.",
    inRow(
      new StringSelectMenuBuilder()
        .setCustomId(`tcfg_o_rm:${panel.id}`)
        .setPlaceholder("Escolha as opções para remover…")
        .setMinValues(1)
        .setMaxValues(Math.max(1, Math.min(panel.options.length - 1, 25)))
        .addOptions(panel.options.slice(0, 25).map(optionSelectItem))
    )
  );
  return [header(panel, "opcoes_remover", ["Categorias", "Remover"], "Escolha o que sai do menu · o painel mantém pelo menos **1** opção."), content, navRow(`tcfg_go:${panel.id}:opcoes`)];
}

function buildOptionDetail(panel, opt) {
  const roleSelect = new RoleSelectMenuBuilder()
    .setCustomId(`tcfg_o_roles:${panel.id}:${opt.key}`)
    .setPlaceholder("Cargos desta opção (opcional)")
    .setMinValues(0)
    .setMaxValues(10);
  if (opt.staffRoles?.length) roleSelect.setDefaultRoles(...opt.staffRoles.slice(0, 10));

  const content = block(
    short(opt.label, 60),
    "Cargos próprios são marcados e podem atender.",
    text(
      [
        `**Emoji** · ${optionEmoji(opt) ? `${opt.emoji.trim()} (\`${short(opt.emoji, 40)}\`)` : "nenhum"}`,
        `**Descrição** · \`${short(opt.description)}\``,
        `**Título no ticket** · \`${short(opt.title)}\``,
        `**Mensagem** · \`${short(opt.message ?? "Usa a mensagem padrão", 70)}\``,
        `**Cargos** · ${opt.staffRoles?.length ? rolesText(opt.staffRoles) : "`Usa os cargos do painel`"}`,
      ].join("\n")
    ),
    inRow(
      labelButton(`tcfg_o_edit:${panel.id}:${opt.key}`, "Editar", { emoji: EMOJI.edit }),
      labelButton(`tcfg_o_emoji:${panel.id}:${opt.key}`, "Emoji"),
      labelButton(`tcfg_o_del:${panel.id}:${opt.key}`, "Remover", {
        style: ButtonStyle.Danger,
        disabled: panel.options.length <= 1,
      }),
      labelButton(`tcfg_o_rolesreset:${panel.id}:${opt.key}`, "Cargos do painel", { disabled: !opt.staffRoles?.length })
    ),
    inRow(roleSelect)
  );

  return [
    header(panel, "opcoes", ["Categorias", plain(opt.label, 30)], `Categoria **${plain(opt.label, 30)}** · cargos **${opt.staffRoles?.length ? "próprios" : "do painel"}**.`),
    content,
    navRow(`tcfg_go:${panel.id}:opcoes`),
  ];
}

// ---------- Ticket interno ----------

function buildSecInterno(panel, guild) {
  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`tcfg_i_chan:${panel.id}`)
    .setPlaceholder("Canal onde os tópicos são criados")
    .setChannelTypes(ChannelType.GuildText)
    .setMinValues(1)
    .setMaxValues(1);
  if (panel.ticketChannelId && guild?.channels.cache.has(panel.ticketChannelId)) {
    channelSelect.setDefaultChannels(panel.ticketChannelId);
  }

  const content = block(
    null,
    null,
    row(
      [
        "### Mensagem do ticket",
        `-# Título · \`${short(panel.internalHeading)}\``,
        `-# Mensagem · \`${short(panel.internalMessage)}\``,
        `-# Nome do tópico · \`${short(panel.threadName)}\``,
      ],
      `tcfg_i_text:${panel.id}`,
      { emoji: EMOJI.pencil3 }
    ),
    row(
      [
        "**Título da opção**",
        panel.mode === "button" && panel.options[0]
          ? `-# Atual · \`${short(panel.options[0].title)}\` (ex.: SUPORTE)`
          : "-# Edita o título da opção do botão (ex.: SUPORTE).",
      ],
      `tcfg_i_opttitle:${panel.id}`,
      { emoji: EMOJI.edit }
    ),
    row(
      [
        "**Imagens**",
        `-# Até ${MAX_IMAGES}, por arquivo ou link · ${panel.internalSources.length ? `${panel.internalSources.length} definida(s)` : "nenhuma"}`,
      ],
      `tcfg_i_images:${panel.id}`,
      { emoji: EMOJI.gallery }
    ),
    row(["**Cor**", `-# Barra lateral · ${colorName(panel.internalColor)} · não muda ao assumir`], `tcfg_color:${panel.id}:internalColor`, {
      emoji: EMOJI.brush,
    }),
    row(
      [
        "**Exibição dentro do ticket**",
        `-# Aberto por · ${onOff(panel.showAuthorLine)} · Opção selecionada · ${onOff(panel.showOptionLine)} · Rodapé · ${onOff(panel.showTicketFooter)}`,
      ],
      `tcfg_go:${panel.id}:interno_exibicao`,
      { emoji: EMOJI.more }
    )
  );

  const topic = block(
    "Arquivamento automático",
    `O tópico arquiva após ${ARCHIVE_OPTIONS[panel.archiveMinutes]} sem mensagens.`,
    inRow(
      new StringSelectMenuBuilder()
        .setCustomId(`tcfg_i_arch:${panel.id}`)
        .setPlaceholder("Arquivar após inatividade…")
        .addOptions(
          Object.entries(ARCHIVE_OPTIONS).map(([value, label]) => ({
            label,
            value,
            default: Number(value) === panel.archiveMinutes,
          }))
        )
    ),
    text(`### Canal dos tickets\n-# Atual · ${panel.ticketChannelId ? `<#${panel.ticketChannelId}>` : "o mesmo canal do painel"}`),
    inRow(channelSelect),
    inRow(
      labelButton(`tcfg_i_chanreset:${panel.id}`, "Usar o canal do painel", { disabled: !panel.ticketChannelId })
    )
  );

  return [
    header(
      panel,
      "interno",
      ["Boas-vindas"],
      `Arquivamento após **${ARCHIVE_OPTIONS[panel.archiveMinutes]}** · tópicos ${panel.ticketChannelId ? `em <#${panel.ticketChannelId}>` : "no canal do painel"}.`
    ),
    content,
    topic,
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:interno`),
  ];
}

function buildSecInternoExibicao(panel) {
  const content = block(
    null,
    null,
    switchRow(
      [
        "### Linha \"Aberto por\"",
        "-# Mostra quem abriu o ticket, dentro do ticket.",
      ],
      `tcfg_i_authorline:${panel.id}`,
      panel.showAuthorLine
    ),
    switchRow(
      [
        "**Linha \"Opção selecionada\"**",
        "-# Mostra qual categoria o membro escolheu.",
      ],
      `tcfg_i_optline:${panel.id}`,
      panel.showOptionLine
    ),
    switchRow(
      [
        "**Rodapé do ticket**",
        "-# Nome do painel, número e quando foi aberto.",
      ],
      `tcfg_i_footer:${panel.id}`,
      panel.showTicketFooter
    )
  );
  return [
    header(
      panel,
      "interno_exibicao",
      ["Boas-vindas", "Exibição"],
      `Aberto por **${yesNo(panel.showAuthorLine)}** · opção selecionada **${yesNo(panel.showOptionLine)}** · rodapé **${yesNo(panel.showTicketFooter)}**.`
    ),
    content,
    navRow(`tcfg_back:${panel.id}:interno`),
  ];
}

// Botões Assumir / Finalizar (abre pelo "Interações" do editor de boas-vindas)
function buildSecInternoBotoes(panel) {
  const info = (name, label, style, emoji) => [
    `**${name}**`,
    `-# Texto · \`${short(label, 30)}\` · Cor · ${BUTTON_STYLES[style]}`,
    `-# Emoji · ${emoji ?? "nenhum"}`,
  ];
  const content = block(
    "Botões do ticket",
    "Os botões que a equipe usa para gerenciar o ticket.",
    row(
      [
        ...info("Assumir ticket", panel.claimButtonLabel, panel.claimButtonStyle, panel.claimButtonEmoji),
        `-# Depois de assumido · \`${short(panel.claimedButtonLabel, 30)}\` (fica cinza)`,
      ],
      `tcfg_tb:${panel.id}:claim`,
      { emoji: EMOJI.pencil3 }
    ),
    row(info("Finalizar ticket", panel.closeButtonLabel, panel.closeButtonStyle, panel.closeButtonEmoji), `tcfg_tb:${panel.id}:close`, {
      emoji: EMOJI.pencil3,
    }),
    restoreRow(`tcfg_tbreset:${panel.id}`)
  );

  return [
    header(panel, "interno_botoes", ["Boas-vindas", "Botões"], "Vale para os próximos tickets abertos."),
    content,
    navRow(`tcfg_back:${panel.id}:interno`),
  ];
}

// ---------- Reivindicação ----------

function buildSecReivindicacao(panel) {
  const content = block(
    null,
    null,
    switchRow(
      [
        "### Reivindicação automática",
        "-# Quando alguém da equipe escreve no ticket, ele é assumido sozinho, sem clicar em Assumir.",
      ],
      `tcfg_c_auto:${panel.id}`,
      panel.autoClaim
    ),
    row(
      [
        "**Mensagem de ticket assumido**",
        `-# Mensagem · \`${short(panel.claimedMessage, 60)}\``,
        `-# Rodapé · \`${short(panel.claimedFooter, 60)}\``,
      ],
      `tcfg_c_text:${panel.id}`,
      { emoji: EMOJI.pencil3 }
    ),
    row(["**Cor ao assumir**", `-# Barra lateral da mensagem de assumido · ${colorName(panel.claimedColor)}`], `tcfg_color:${panel.id}:claimedColor`, {
      emoji: EMOJI.brush,
    })
  );

  return [
    header(
      panel,
      "reivindicacao",
      ["Atendimento", "Reivindicação"],
      `Reivindicação automática **${panel.autoClaim ? "ligada" : "desligada"}** · variáveis {staff} {user} {server} {tempo_atual}.`
    ),
    content,
    navRow(`tcfg_go:${panel.id}:atendimento`, `tcfg_go:${panel.id}:reivindicacao`),
  ];
}

// ---------- Mensagens do sistema ----------

function buildSecSucesso(panel) {
  const open = [
    row(
      [
        "**Textos da confirmação**",
        `-# Título · \`${short(panel.successTitle)}\``,
        `-# Mensagem · \`${short(panel.successMessage, 60)}\``,
      ],
      `tcfg_su_text:${panel.id}`,
      { emoji: EMOJI.pencil3 }
    ),
    row(["**Cor da confirmação**", `-# Barra lateral · ${colorName(panel.successColor)}`], `tcfg_color:${panel.id}:successColor`, {
      emoji: EMOJI.brush,
    }),
    row(
      [
        "**Botão para o ticket**",
        `-# Texto · \`${short(panel.successButtonLabel, 30)}\``,
        `-# Estado · ${onOff(panel.successButtonEnabled)}`,
      ],
      `tcfg_su_btn:${panel.id}`,
      { emoji: EMOJI.edit, disabled: !panel.successButtonEnabled }
    ),
    switchRow(
      ["**Mostrar botão**", "-# Desligado, a confirmação aparece sem o botão de ir ao ticket."],
      `tcfg_su_toggle:${panel.id}`,
      panel.successButtonEnabled
    )
  ];

  const close = [
    row(
      [
        "**Textos e botão da confirmação**",
        `-# Título · \`${short(panel.closeConfirmTitle)}\``,
        `-# Mensagem · \`${short(panel.closeConfirmMessage, 60)}\``,
        `-# Botão · \`${short(panel.closeConfirmButtonLabel, 30)}\``,
      ],
      `tcfg_cc_text:${panel.id}`,
      { emoji: EMOJI.pencil3 }
    ),
    row(["**Cor da confirmação**", `-# Barra lateral · ${colorName(panel.closeConfirmColor)}`], `tcfg_color:${panel.id}:closeConfirmColor`, {
      emoji: EMOJI.brush,
    })
  ];

  const limit = [
    row(
      [
        "**Textos do aviso**",
        `-# Título · \`${short(panel.limitTitle)}\``,
        `-# Mensagem · \`${short(panel.limitMessage, 60)}\``,
      ],
      `tcfg_lim_text:${panel.id}`,
      { emoji: EMOJI.pencil3 }
    ),
    row(["**Cor do aviso**", `-# Barra lateral · ${colorName(panel.limitColor)}`], `tcfg_color:${panel.id}:limitColor`, {
      emoji: EMOJI.brush,
    })
  ];

  return [
    header(panel, "sucesso", ["Mensagens"], "Confirmação ao abrir, ao finalizar e aviso de limite."),
    addCollapsible(new ContainerBuilder(), [
      { label: "Ao abrir o ticket", expanded: true, components: open },
      { label: "Ao finalizar o ticket", components: close },
      { label: "Limite de tickets atingido", components: limit },
    ]),
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:sucesso`),
  ];
}

// ---------- Cargos ----------

function buildSecCargos(panel, guild) {
  const attend = new RoleSelectMenuBuilder()
    .setCustomId(`tcfg_r_attend:${panel.id}`)
    .setPlaceholder("Cargos que podem assumir e finalizar…")
    .setMinValues(0)
    .setMaxValues(10);
  if (panel.attendRoles.length) attend.setDefaultRoles(...panel.attendRoles.slice(0, 10));

  const mention = new RoleSelectMenuBuilder()
    .setCustomId(`tcfg_r_mention:${panel.id}`)
    .setPlaceholder("Cargos marcados quando abrir um ticket…")
    .setMinValues(0)
    .setMaxValues(10);
  if (panel.mentionRoles.length) mention.setDefaultRoles(...panel.mentionRoles.slice(0, 10));

  const channel = new ChannelSelectMenuBuilder()
    .setCustomId(`tcfg_i_chan:${panel.id}`)
    .setPlaceholder("Canal onde as threads nascem…")
    .setChannelTypes(ChannelType.GuildText);
  if (panel.ticketChannelId && guild?.channels.cache.has(panel.ticketChannelId)) channel.setDefaultChannels(panel.ticketChannelId);

  const channelBlock = block(
    "Canal-base",
    "Onde as threads dos tickets nascem.",
    text(`**Atual** · ${panel.ticketChannelId ? `<#${panel.ticketChannelId}>` : "o mesmo canal do painel"}`),
    inRow(channel),
    restoreRow(`tcfg_i_chanreset:${panel.id}`, { disabled: !panel.ticketChannelId })
  );

  const attendBlock = block(
    "Atendimento",
    "Quem pode assumir e finalizar os tickets.",
    text(`**Atual** · ${rolesText(panel.attendRoles)}`),
    inRow(attend),
    restoreRow(`tcfg_r_reset:${panel.id}:attend`, { disabled: !panel.custom.attendRoles })
  );

  const mentionBlock = block(
    "Marcações",
    "Quem é chamado quando um ticket é aberto.",
    text(`**Atual** · ${rolesText(panel.mentionRoles)}`),
    inRow(mention),
    restoreRow(`tcfg_r_reset:${panel.id}:mention`, { disabled: !panel.custom.mentionRoles })
  );

  return [
    header(
      panel,
      "cargos",
      ["Equipe e cargos"],
      `${panel.ticketChannelId ? `<#${panel.ticketChannelId}> · ` : ""}**${panel.attendRoles.length}** cargo(s) atendem · **${panel.mentionRoles.length}** marcado(s) ao abrir.`
    ),
    channelBlock,
    attendBlock,
    mentionBlock,
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:cargos`),
  ];
}

// ---------- Regras e limites ----------

function buildSecRegras(panel) {
  const content = block(
    "Como os tickets funcionam",
    "Limite, motivo e confirmação do atendimento.",
    row(
      [
        "**Limite por pessoa**",
        `-# Tickets abertos ao mesmo tempo · ${panel.maxPerUser === 0 ? "sem limite" : panel.maxPerUser}`,
      ],
      `tcfg_g_limit:${panel.id}`,
      { emoji: EMOJI.edit }
    ),
    switchRow(
      [
        "**Perguntar o motivo ao abrir**",
        "-# O membro descreve o motivo antes do ticket ser criado.",
      ],
      `tcfg_g_reason:${panel.id}`,
      panel.askReason
    ),
    switchRow(
      [
        "**Confirmar antes de finalizar**",
        "-# A equipe confirma antes do tópico ser excluído.",
      ],
      `tcfg_g_confirm:${panel.id}`,
      panel.confirmClose
    )
  );

  return [header(
      panel,
      "regras",
      ["Atendimento", "Regras e limites"],
      `Limite **${panel.maxPerUser === 0 ? "sem limite" : panel.maxPerUser}** · motivo **${yesNo(panel.askReason)}** · confirmação **${yesNo(panel.confirmClose)}**.`
    ), content, navRow(`tcfg_go:${panel.id}:atendimento`, `tcfg_go:${panel.id}:regras`)];
}

// ---------- Publicação ----------

function buildSecPublicacao(panel, guild) {
  const sendSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`tcfg_s_send:${panel.id}`)
    .setPlaceholder("Escolha o canal do painel…")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);

  const send = block(
    "Painel público",
    "Escolha onde os membros abrirão tickets.",
    inRow(sendSelect)
  );

  const look = block(
    "Aparência",
    null,
    row(["**Conteúdo e botão**", "-# Texto, mídia, layout e abertura."], `tcfg_go:${panel.id}:aparencia`, { emoji: EMOJI.brush }),
    row(
      ["**Reenviar painel**", panel.sent.length ? "-# Atualiza o painel já publicado." : "-# Publique o painel primeiro."],
      `tcfg_s_refresh:${panel.id}`,
      { emoji: EMOJI.reload, disabled: !panel.sent.length }
    )
  );

  return [header(panel, "publicacao"), send, look, navRow(`tcfg_manage:${panel.id}`)];
}

// ---------- Estrutura e Automações ----------

function buildSecEstrutura(panel) {
  const content = block(
    "Estrutura",
    null,
    row(
      ["**Canais e equipe**", `-# ${panel.ticketChannelId ? `<#${panel.ticketChannelId}>` : "Canal do painel"} · ${panel.attendRoles.length} cargo(s).`],
      `tcfg_go:${panel.id}:canais`
    ),
    actionRow(
      ["**Categorias**", `-# ${panel.mode === "button" ? "Abertura direta, sem escolha de motivo." : `${panel.options.length} motivo(s) de atendimento.`}`],
      `tcfg_go:${panel.id}:opcoes`,
      "Abrir"
    )
  );
  return [header(panel, "estrutura"), content, navRow(`tcfg_manage:${panel.id}`)];
}

// Painel em container no lugar do modal: canal-base e cargos
function buildSecCanais(panel, guild) {
  const channel = new ChannelSelectMenuBuilder()
    .setCustomId(`tcfg_i_chan:${panel.id}`)
    .setPlaceholder("Faça uma seleção")
    .setChannelTypes(ChannelType.GuildText);
  if (panel.ticketChannelId && guild?.channels.cache.has(panel.ticketChannelId)) channel.setDefaultChannels(panel.ticketChannelId);

  const roles = (kind, ids) => {
    const menu = new RoleSelectMenuBuilder()
      .setCustomId(`tcfg_r_${kind}:${panel.id}:canais`)
      .setPlaceholder("Faça uma seleção")
      .setMinValues(0)
      .setMaxValues(10);
    if (ids.length) menu.setDefaultRoles(...ids.slice(0, 10));
    return menu;
  };

  const content = block(
    "Configuração dos tickets",
    null,
    text("**Canal-base** (onde as threads nascem)"),
    inRow(channel),
    text("**Cargos da equipe**\n-# Atendem e veem os tickets."),
    inRow(roles("attend", panel.attendRoles)),
    text("**Cargos marcados**\n-# Chamados quando um ticket é aberto."),
    inRow(roles("mention", panel.mentionRoles))
  );
  return [header(
      panel,
      "canais",
      ["Estrutura", "Canais e equipe"],
      `Canal-base ${panel.ticketChannelId ? `<#${panel.ticketChannelId}>` : "**o do painel**"} · **${panel.attendRoles.length}** cargo(s) · **${panel.mentionRoles.length}** marcado(s) ao abrir.`
    ), content, navRow(`tcfg_go:${panel.id}:estrutura`)];
}

function buildSecAutomacoes(panel) {
  const content = block(
    "Automações",
    null,
    actionRow(["**Atendimento**", "-# Abertura, controles, horário e avisos."], `tcfg_go:${panel.id}:atendimento`, "Abrir")
  );
  return [header(panel, "automacoes"), content, navRow(`tcfg_manage:${panel.id}`)];
}

// ---------- Gerenciar ----------

function buildSecGerenciar(panel) {
  const content = block(
    "Gerenciamento",
    "Ações sobre este painel.",
    row(["**Renomear**", `-# Nome atual · \`${short(panel.name)}\``], `tcfg_x_rename:${panel.id}`, { emoji: EMOJI.edit }),
    row(["**Duplicar**", "-# Cria uma cópia com as mesmas configurações, sem enviar."], `tcfg_x_dup:${panel.id}`, {
      emoji: EMOJI.more,
    }),
    row(["**Excluir**", "-# Remove o painel, suas imagens e as mensagens enviadas."], `tcfg_x_del:${panel.id}`, {
      emoji: EMOJI.trash,
      style: ButtonStyle.Danger,
    })
  );

  return [header(panel, "gerenciar", ["Gerenciar painel"], "Renomear, duplicar ou excluir este painel."), content, navRow(`tcfg_manage:${panel.id}`)];
}

function buildDeleteConfirm(panel, open = 0) {
  // Sem caminho "Painel › ..." nesta tela (NO_CRUMB avisa o decorador do /menu): é só a pergunta e os botões
  const container = box()
    .addTextDisplayComponents(
      text(
        [
          `### ${mark(EMOJI.trash)} Excluir ${plain(panel.name, 40)}?`,
          "-# Apaga a configuração, as imagens e a publicação.",
          open ? `-# Existem ${plural(open, "ticket aberto", "tickets abertos")}: eles continuam funcionando com as configurações padrão.` : null,
        ]
          .filter(Boolean)
          .join("\n") + NO_CRUMB
      )
    )
    .addActionRowComponents(
      inRow(
        labelButton(`tcfg_x_delok:${panel.id}`, "Confirmar exclusão", { style: ButtonStyle.Danger }),
        labelButton(`tcfg_manage:${panel.id}`, "Voltar")
      )
    );
  return [container];
}

// ---------- Painel staff ----------

function staffToggleItem(panel, key) {
  const t = STAFF_TOGGLES[key];
  const on = Boolean(panel.staff[key]);
  return switchRow([`**${t.title}**`, `-# ${t.desc}`], `tcfg_sp_tg:${panel.id}:${key}`, on);
}

function staffGroupItem(panel, groupId) {
  const group = STAFF_GROUPS[groupId];
  const lines = [`**${group.title}**`];
  for (const key of group.fields) {
    const spec = STAFF_FIELDS[key];
    lines.push(`-# ${spec.label} · \`${short(panel.staff[key] || (spec.emoji ? "Sem emoji" : panel.staff[key]), 50)}\``);
  }
  return row(lines, `tcfg_sp_edit:${panel.id}:${groupId}`, { emoji: EMOJI.edit });
}

function staffColorItem(panel, field) {
  const [title, hint] = STAFF_COLOR_LABELS[field];
  return row([`**${title}**`, `-# ${hint} · ${colorName(panel[field])}`], `tcfg_color:${panel.id}:${field}`, { emoji: EMOJI.brush });
}

function staffCategoryItems(panel) {
  const current = panel.staff.callCategoryId;
  const select = new ChannelSelectMenuBuilder()
    .setCustomId(`tcfg_sp_cat:${panel.id}`)
    .setPlaceholder("Escolha a categoria da call…")
    .setChannelTypes(ChannelType.GuildCategory)
    .setMinValues(1)
    .setMaxValues(1);
  if (current) select.setDefaultChannels(current);

  return [
    row(
      ["**Categoria da call**", `-# Onde a call é criada · ${current ? `<#${current}>` : "mesma categoria do canal do ticket"}`],
      `tcfg_sp_catreset:${panel.id}`,
      { emoji: EMOJI.reload, disabled: !current }
    ),
    inRow(select),
  ];
}

// Tela principal: liga/desliga, opções ativas e atalho para as subtelas
function buildSecPainelStaff(panel) {
  const s = panel.staff;
  const optionSelect = new StringSelectMenuBuilder()
    .setCustomId(`tcfg_sp_opts:${panel.id}`)
    .setPlaceholder("Opções ativas no menu…")
    .setMinValues(0)
    .setMaxValues(4)
    .addOptions(
      Object.entries(OPTION_TOGGLES).map(([key, toggle]) => ({
        label: OPTION_NAMES[key],
        description: key === "call" ? "Staff e autor do ticket." : "Somente a staff.",
        value: key,
        default: Boolean(s[toggle]),
      }))
    );

  // id com ":sp" no fim para não repetir o do seletor de seções do cabeçalho (o handler é o mesmo)
  const tabSelect = new StringSelectMenuBuilder()
    .setCustomId(`tcfg_sect:${panel.id}:sp`)
    .setPlaceholder("O que você quer editar?")
    .addOptions(
      Object.entries(STAFF_SUBTABS).map(([value, tab]) => ({
        label: tab.title,
        description: tab.hint.slice(0, 100),
        value,
      }))
    );

  const top = block(null, null, staffToggleItem(panel, "enabled"));

  const menu = block(
    "Itens do menu de três pontos",
    "Mencionar autor, adicionar e remover são só da staff; criar call é da staff e do autor.",
    inRow(optionSelect)
  );

  const edit = block("Editar textos e ajustes", "Tudo é configurável: textos, nomes, emojis, cores e permissões.", inRow(tabSelect));

  return [
    header(
      panel,
      "painelstaff",
      ["Atendimento", "Painel staff"],
      `Painel staff **${panel.staff.enabled ? "ligado" : "desligado"}** · botão de três pontos que surge quando o ticket é assumido.`
    ),
    top,
    menu,
    edit,
    navRow(`tcfg_go:${panel.id}:atendimento`, `tcfg_go:${panel.id}:painelstaff`),
  ];
}

function buildStaffSubtab(key) {
  return (panel) => {
    const tab = STAFF_SUBTABS[key];
    const container = box();

    tab.items.forEach((entry) => {
      const [type, id] = entry;
      if (type === "toggle") container.addSectionComponents(staffToggleItem(panel, id));
      else if (type === "group") container.addSectionComponents(staffGroupItem(panel, id));
      else if (type === "color") container.addSectionComponents(staffColorItem(panel, id));
      else if (type === "format") {
        const select = new StringSelectMenuBuilder()
          .setCustomId(`tcfg_sp_fmt:${panel.id}`)
          .setPlaceholder("Formato da mensagem…")
          .addOptions(
            Object.entries(MENTION_FORMATS).map(([value, f]) => ({
              label: f.label,
              description: f.description,
              value,
              default: panel.staff.mentionFormat === value,
            }))
          );
        container
          .addTextDisplayComponents(
            text(
              [
                "**Formato da mensagem enviada ao autor**",
                `-# Atual · ${MENTION_FORMATS[panel.staff.mentionFormat].label}. Em embed e texto puro, marcadores como {separador} e {imagem} são ignorados.`,
              ].join("\n")
            )
          )
          .addActionRowComponents(inRow(select));
      } else if (type === "category") {
        const [section, selectRow] = staffCategoryItems(panel);
        container.addSectionComponents(section).addActionRowComponents(selectRow);
      }
    });

    return [
      header(panel, key, ["Atendimento", "Painel staff", tab.title], `${tab.hint.charAt(0).toUpperCase()}${tab.hint.slice(1)}${/[.!?]$/.test(tab.hint) ? "" : "."}`),
      container,
      navRow(`tcfg_go:${panel.id}:painelstaff`, `tcfg_go:${panel.id}:${key}`),
    ];
  };
}

// ---------- Editor de mensagem ----------
// Todas as telas onde se edita uma mensagem dos tickets usam este mesmo molde:
// cabeçalho (título, caminho e resumo), "Editar mensagem" com o bloco, Conteúdo, Mídia, Aparência,
// Interações, Publicação e Prévia completa. O Voltar é só texto e leva para a tela de onde se veio
// (o handler guarda o caminho; se não houver, volta para a tela indicada em `back`).
const line = (title, hint, id, emoji, style) => row([`**${title}**`, `-# ${hint}`], id, { emoji, style });

function editor(panel, { id, title, trail, color, look, layout = "Container", images = 0, content, media, interactions, publish, extras = [], preview, back }) {
  const colorText = colorName(panel[color]).toLowerCase();

  const head = box()
    .addTextDisplayComponents(text(`### ${title} · Editor\n${crumb(plain(panel.name, 30), ...trail, "Editor")}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(`-# ${layout} · **1/1** · Layout · **${layout}** · Cor · **${colorText}** · Imagem · **${images ? "sim" : "não"}**`)
    );

  const body = box()
    .addTextDisplayComponents(text("### Editar mensagem\n-# Escolha o que quer mudar."))
    .addSeparatorComponents(sep())
    .addSectionComponents(
      row(["**Blocos da mensagem** · 1/1", "-# Selecione o bloco que quer editar."], `tcfg_blk:${panel.id}:${id}`, {
        emoji: EMOJI.more,
        style: ButtonStyle.Primary,
      })
    )
    .addSeparatorComponents(sep())
    .addSectionComponents(line("Conteúdo", "Texto configurado", content, EMOJI.pencil3));

  if (media) body.addSectionComponents(line("Mídia", images ? `${images} imagem(ns)` : "Sem imagem", media, EMOJI.gallery));

  const colorId = look ?? `tcfg_color:${panel.id}:${color}`;
  body.addSectionComponents(line("Aparência", `${layout} · ${colorText}`, colorId, EMOJI.brush));
  if (interactions) body.addSectionComponents(line("Interações", interactions[0], interactions[1], EMOJI.touch));
  if (publish) body.addSectionComponents(line("Publicação", publish[0], publish[1], EMOJI.send));
  for (const extra of extras) body.addSectionComponents(extra);

  if (preview) {
    body.addSeparatorComponents(sep());
    body.addSectionComponents(
      line("Prévia completa", "Confira todos os blocos, imagens e botões antes de publicar.", `tcfg_prev:${panel.id}:${preview}`, EMOJI.lupa)
    );
  }
  return [head, body, navRow(`tcfg_back:${panel.id}:${back}`)];
}

const panelState = (p) => (p.sent.length ? `Publicado em ${plural(p.sent.length, "canal", "canais")}` : "Não publicado");

const edPanel = (p) =>
  editor(p, {
    id: "aparencia",
    title: "Tickets",
    trail: [],
    color: "color",
    look: `tcfg_go:${p.id}:painel_visual`,
    layout: PANEL_FORMATS[p.panelFormat].label,
    images: p.panelSources.length + (p.panelThumb ? 1 : 0),
    content: `tcfg_a_text:${p.id}`,
    media: `tcfg_a_images:${p.id}`,
    interactions: ["Botões e menus", `tcfg_go:${p.id}:abertura`],
    publish: [panelState(p), `tcfg_go:${p.id}:publicacao`],
    preview: "panel",
    back: "publicacao",
  });

// Aparência do painel público, no mesmo modelo da tela do /mensagem
function buildSecPainelVisual(panel) {
  const hex = panel.color != null && !Object.values(COLOR_PRESETS).some((c) => c.value === panel.color);
  const tintable = panel.panelFormat !== "text";

  const formatSelect = new StringSelectMenuBuilder()
    .setCustomId(`tcfg_a_format:${panel.id}`)
    .setPlaceholder("Formato do painel")
    .addOptions(
      Object.entries(PANEL_FORMATS).map(([value, f]) => ({
        value,
        label: f.label,
        description: f.desc,
        default: panel.panelFormat === value,
      }))
    );

  const colorSelect = new StringSelectMenuBuilder()
    .setCustomId(`tcfg_a_preset:${panel.id}`)
    .setPlaceholder("Escolha uma cor pronta")
    .addOptions(
      Object.entries(COLOR_PRESETS).map(([value, c]) => ({
        value,
        label: c.label,
        default: (panel.color ?? null) === c.value,
      }))
    );

  const content = box()
    .addTextDisplayComponents(text("**Formato**  ·  como o painel aparece\n-# Trocar para Embed reenvia os painéis já publicados."))
    .addActionRowComponents(inRow(formatSelect))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(
        `**Cor da barra**  ·  \`${colorName(panel.color)}\`\n-# ${tintable ? "Aparece na lateral do painel." : "A cor só vale nos formatos Container e Embed."}`
      )
    )
    .addActionRowComponents(inRow(colorSelect))
    .addSectionComponents(
      row(
        [`**Cor sob medida**  ·  ${hex ? `\`${colorName(panel.color)}\`` : "nenhuma"}`, "-# Qualquer cor em hexadecimal, como #FF8800."],
        `tcfg_a_color:${panel.id}`,
        { emoji: EMOJI.brush }
      )
    )
    .addSectionComponents(
      switchRow(
        [`**Espaçamento amplo**  ·  ${panel.panelWide ? "ligado" : "desligado"}`, "-# Os separadores do painel ficam maiores."],
        `tcfg_a_wide:${panel.id}`,
        panel.panelWide
      )
    )
    .addSectionComponents(line("Prévia completa", "Veja como o painel vai ficar.", `tcfg_prev:${panel.id}:panel`, EMOJI.lupa));

  return [
    header(panel, "painel_visual", ["Aparência"], `Formato **${PANEL_FORMATS[panel.panelFormat].label}** · cor **${colorName(panel.color).toLowerCase()}**.`),
    content,
    navRow(`tcfg_back:${panel.id}:aparencia`),
  ];
}

const edInternal = (p) =>
  editor(p, {
    id: "interno",
    title: "Boas-vindas do ticket",
    trail: ["Atendimento", "Boas-vindas"],
    color: "internalColor",
    images: p.internalSources.length + (p.internalThumb ? 1 : 0),
    content: `tcfg_i_text:${p.id}`,
    media: `tcfg_i_images:${p.id}`,
    interactions: ["Botões Assumir e Finalizar", `tcfg_go:${p.id}:interno_botoes`],
    extras: [row(["**Exibição**", "-# Linhas exibidas no ticket."], `tcfg_go:${p.id}:interno_exibicao`)],
    preview: "interno",
    back: "atendimento",
  });

const edSuccess = (p) =>
  editor(p, {
    id: "ed_success",
    title: "Ticket · Confirmação de abertura",
    trail: ["Atendimento", "Confirmação de abertura"],
    color: "successColor",
    content: `tcfg_su_text:${p.id}`,
    interactions: [p.successButtonEnabled ? "Botão para o ticket" : "Sem botão", `tcfg_su_toggle:${p.id}`],
    preview: "system",
    back: "atendimento",
  });

const edClose = (p) =>
  editor(p, { id: "ed_close", title: "Ticket · Finalizar ticket", trail: ["Atendimento", "Finalizar ticket"], color: "closeConfirmColor", content: `tcfg_cc_text:${p.id}`, preview: "system", back: "atendimento" });

const edLimit = (p) =>
  editor(p, { id: "ed_limit", title: "Ticket · Limite atingido", trail: ["Atendimento", "Limite atingido"], color: "limitColor", content: `tcfg_lim_text:${p.id}`, preview: "system", back: "atendimento" });

const edClaimed = (p) =>
  editor(p, {
    id: "reivindicacao",
    title: "Ticket · Assumido",
    trail: ["Atendimento", "Ticket assumido"],
    color: "claimedColor",
    content: `tcfg_c_text:${p.id}`,
    extras: [switchRow(["**Reivindicação automática**", "-# Assume quando a equipe escreve."], `tcfg_c_auto:${p.id}`, p.autoClaim)],
    preview: "claimed",
    back: "atendimento",
  });

const edOff = (p) =>
  editor(p, { id: "ed_off", title: "Ticket · Fora do horário", trail: ["Atendimento", "Fora do horário"], color: "offColor", content: `tcfg_off_text:${p.id}`, preview: "off", back: "atendimento" });

// Atendimento: mensagens e avisos agrupados, cada bloco no seu container
function buildAtendimento(panel) {
  const head = box()
    .addTextDisplayComponents(text(`### Atendimento\n${crumb(plain(panel.name, 30), "Atendimento")}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(`Menu em **${panel.mode === "button" ? "botão" : "dropdown"}** · reivindicação **${panel.autoClaim ? "ligada" : "desligada"}** · horário **${panel.hours.on ? "ligado" : "desligado"}**.`)
    );
  const first = (title, name, hint, id, emoji) =>
    row([`### ${title}`, `**${name}**`, `-# ${hint}`], id, { emoji, style: ButtonStyle.Primary });
  const open = box().addSectionComponents(
    first("Abertura e equipe", "Mensagem de boas-vindas", "Conteúdo exibido quando o ticket é aberto.", `tcfg_go:${panel.id}:interno`, EMOJI.edit),
    line("Ticket assumido", "Mensagem e reivindicação automática.", `tcfg_go:${panel.id}:reivindicacao`, EMOJI.edit),
    line("Painel staff", "Botões da equipe no ticket.", `tcfg_go:${panel.id}:painelstaff`, EMOJI.gear),
    line("Regras e limites", "Limite, motivo e confirmação.", `tcfg_go:${panel.id}:regras`, EMOJI.gear)
  );
  const h = panel.hours;
  const availability = box().addSectionComponents(
    first("Disponibilidade", "Horário de atendimento", h.on ? `${h.start} às ${h.end}.` : "Desligado.", `tcfg_hours:${panel.id}`, EMOJI.gear),
    line("Mensagem fora do horário", h.block ? "Bloqueia a abertura e mostra este aviso no clique." : "Abre o ticket e mostra este aviso.", `tcfg_go:${panel.id}:ed_off`, EMOJI.edit)
  );
  const notices = box().addSectionComponents(
    first("Avisos", "Confirmação de abertura", "Mostrada a quem abriu o ticket.", `tcfg_go:${panel.id}:ed_success`, EMOJI.edit),
    line("Finalizar ticket", "Confirmação antes de excluir.", `tcfg_go:${panel.id}:ed_close`, EMOJI.edit),
    line("Limite atingido", "Aviso de limite por pessoa.", `tcfg_go:${panel.id}:ed_limit`, EMOJI.edit)
  );
  return [head, open, availability, notices, navRow(`tcfg_back:${panel.id}:automacoes`)];
}

function buildMessages(panel) {
  const content = block(
    "Mensagens do sistema",
    null,
    line("Confirmação de abertura", "Depois de abrir o ticket.", `tcfg_go:${panel.id}:ed_success`, EMOJI.edit),
    line("Finalizar ticket", "Antes de excluir o tópico.", `tcfg_go:${panel.id}:ed_close`, EMOJI.edit),
    line("Limite atingido", "Aviso de limite por pessoa.", `tcfg_go:${panel.id}:ed_limit`, EMOJI.edit)
  );
  return [header(panel, "sucesso", ["Mensagens"], "Confirmação de abertura, finalização e limite atingido."), content, navRow(`tcfg_back:${panel.id}:publicacao`)];
}

const SECTIONS = {
  estrutura: buildSecEstrutura,
  canais: buildSecCargos, // a tela de canal e a de cargos agora são uma só

  automacoes: buildSecAutomacoes,
  aparencia: buildSecAparencia,
  imagens_painel: buildSecImagensPainel,
  imagens_interno: buildSecImagensInterno,
  abertura: buildSecAbertura,
  opcoes: buildSecOpcoes,
  opcoes_remover: buildSecOpcoesRemover,
  interno: buildSecInterno,
  interno_exibicao: buildSecInternoExibicao,
  interno_botoes: buildSecInternoBotoes,
  painel_visual: buildSecPainelVisual,
  reivindicacao: buildSecReivindicacao,
  sucesso: buildSecSucesso,
  cargos: buildSecCargos,
  regras: buildSecRegras,
  publicacao: buildSecPublicacao,
  gerenciar: buildSecGerenciar,
  painelstaff: buildSecPainelStaff,
  ...Object.fromEntries(Object.keys(STAFF_SUBTABS).map((key) => [key, buildStaffSubtab(key)])),
  aparencia: edPanel,
  interno: edInternal,
  reivindicacao: edClaimed,
  sucesso: buildMessages,
  ed_success: edSuccess,
  ed_close: edClose,
  ed_limit: edLimit,
  atendimento: buildAtendimento,
  ed_off: edOff,
};

// O Discord limita a 40 componentes por mensagem (contando os aninhados:
// container, seção, texto, botão, separador, linha de ações...).
const MAX_COMPONENTS = 40;

function countComponents(builder) {
  const json = typeof builder.toJSON === "function" ? builder.toJSON() : builder;
  const walk = (c) =>
    1 + (c.components ?? []).reduce((sum, x) => sum + walk(x), 0) + (c.accessory ? walk(c.accessory) : 0);
  return walk(json);
}

// Se a tela passar do limite, remove separadores (do fim para o começo)
function fitComponentLimit(blocks) {
  let total = blocks.reduce((sum, b) => sum + countComponents(b), 0);
  if (total <= MAX_COMPONENTS) return blocks;

  for (let b = blocks.length - 1; b >= 0 && total > MAX_COMPONENTS; b--) {
    const list = blocks[b].components;
    if (!Array.isArray(list)) continue;
    const isSep = (c) => c instanceof SeparatorBuilder && !FOOTER_SEPS.has(c);
    for (let i = list.length - 1; i >= 0 && total > MAX_COMPONENTS; i--) {
      if (isSep(list[i])) {
        list.splice(i, 1);
        total -= 1;
      }
    }
  }
  return blocks;
}

function buildSection(requested, panel, guild) {
  const build = SECTIONS[requested] ?? SECTIONS.publicacao;
  return fitComponentLimit(build(panel, guild));
}

module.exports = {
  buildTicketHome,
  buildPanelManager,
  buildSection,
  buildSecAparencia,
  buildSecInterno,
  buildOptionDetail,
  buildDeleteConfirm,
  DEFAULTS,
};
