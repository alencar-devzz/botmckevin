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
const { crumbLine } = require("./breadcrumb");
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
  ARCHIVE_OPTIONS,
  DEFAULTS,
  colorName,
  optionEmoji,
} = require("../utils/ticketSettings");

// ---------------------------------------------------------------------------
// TELAS DO /menu > Moderação > Tickets
//
// Estilo: cada tela tem um cabeçalho com o nome do painel, o caminho (Painel › ...), o liga/desliga do
// painel no canto e o seletor de seções logo abaixo. Cada bloco de configuração fica no seu container,
// com o título em destaque, a descrição em cinza e um botão só com ícone à direita.
//
// Os ids dos componentes (tcfg_*) são os mesmos de sempre: os handlers não precisam saber do visual.
// O "Voltar" fica numa linha própria fora dos containers (junto do botão de atualizar).
// ---------------------------------------------------------------------------

const EMOJI = {
  edit: { name: "pencil4", id: "1579704719960580226" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  brush: { name: "palette", id: "1579377343821254716" },
  up: { name: "up", id: "1576685975084732557" },
  down: { name: "down", id: "1576685981011148913" },
  left: { name: "left2", id: "1576686022643814480" },
  right: { name: "right2", id: "1576686028587012217" },
  gear: { name: "settings2", id: "1579714999436185761" },
  send: { name: "send", id: "1576686091761885218" },
  back: { name: "return", id: "1576686097830781123" },
  reload: { name: "reload2", id: "1576686116386381984" },
  lupa: { name: "lupa", id: "1576686122501808438" },
  trash: { name: "trash", id: "1576686145683718164" },
  more: { name: "more", id: "1576686110333992990" },
  on: { name: "on4", id: "1579996428456034514" },
  off: { name: "off4", id: "1579996465475100862" },
};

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
  return inRow(iconButton(backId, EMOJI.back));
}

// ---------- cabeçalho com seletor de seções ----------

// Seção "pai" de cada tela (as subtelas do Painel staff e do Ticket interno ficam sob a seção principal)
const PARENT = {
  opcoes_remover: "opcoes",
  imagens_painel: "aparencia",
  imagens_interno: "interno",
  interno_exibicao: "interno",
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
  interno: "publicacao", interno_exibicao: "publicacao", sucesso: "publicacao", gerenciar: "geral",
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

// trail = caminho depois do nome do painel (ex.: ["Aparência"]). O último fica em negrito.
// extraLines = linhas "-#" abaixo do caminho (dica da tela, marcadores...)
// Cabeçalho: título, caminho e (nas telas principais) o seletor de seções
function header(panel, current, trail = []) {
  const name = plain(panel.name, 50);
  const title = new SectionBuilder()
    .addTextDisplayComponents(text(`### ${name}\n${crumbLine(["Moderação", "Tickets", name, ...trail])}`))
    .setButtonAccessory(iconButton(`tcfg_g_enabled:${panel.id}:${current}`, panel.enabled ? EMOJI.on : EMOJI.off));
  const select = new StringSelectMenuBuilder()
    .setCustomId(`tcfg_sect:${panel.id}`)
    .setPlaceholder("Escolha o que configurar...")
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
        iconButton(`tcfg_go:${panel.id}:${next ?? SECTION_ORDER[at]}:r`, EMOJI.right, { disabled: !next })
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
  const totalOpen = Object.values(openByPanel).reduce((sum, n) => sum + n, 0);
  const totalSent = panels.reduce((sum, p) => sum + p.sent.length, 0);

  const title = new SectionBuilder()
    .addTextDisplayComponents(text(`## Painéis de tickets\n${crumbLine(["Moderação", "Tickets"])}`))
    .setButtonAccessory(iconButton("tcfg_master", enabled ? EMOJI.on : EMOJI.off));

  const head = box()
    .addSectionComponents(title)
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(
        [
          `**${plural(panels.length, "painel", "painéis")}** de ${MAX_PANELS} · ${plural(totalSent, "mensagem enviada", "mensagens enviadas")} · ${plural(totalOpen, "ticket aberto", "tickets abertos")}`,
          enabled
            ? "-# Cada painel tem atendimento, opções e publicação próprios."
            : "-# Sistema desativado: ninguém consegue abrir tickets agora.",
        ].join("\n")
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
    list.addTextDisplayComponents(text("-# Nenhum painel por aqui ainda. Toque em **Criar** para começar."));
  } else {
    list.addTextDisplayComponents(
      text(
        panels
          .map((p) => {
            const opts = p.mode === "select" ? ` · ${plural(p.options.length, "opção", "opções")}` : "";
            return `**${plain(p.name, 40)}** · ${modeLabel(p).toLowerCase()}${opts} · ${stateText(p).toLowerCase()} · ${openByPanel[p.id] ?? 0} aberto(s)`;
          })
          .join("\n")
      )
    );
    list.addActionRowComponents(
      inRow(
        new StringSelectMenuBuilder()
          .setCustomId("tcfg_pick")
          .setPlaceholder("Escolha um painel para gerenciar...")
          .addOptions(
            panels.slice(0, 25).map((p) => ({
              label: p.name.slice(0, 100),
              description: `${modeLabel(p)} · ${plural(p.sent.length, "envio", "envios")} · ${p.enabled ? "Ativo" : "Desativado"}`.slice(0, 100),
              value: p.id,
            }))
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
        `**Atendimento** · ${panel.enabled ? "ativo" : "desativado"} · ${plural(open, "ticket aberto", "tickets abertos")} agora`,
        `**Abertura** · ${aberturaText}`,
        `**Estrutura** · tópicos ${panel.ticketChannelId ? `em <#${panel.ticketChannelId}>` : "no mesmo canal do painel"}`,
        `**Equipe** · ${plural(panel.attendRoles.length, "cargo atende", "cargos atendem")} · ${plural(panel.mentionRoles.length, "marcado", "marcados")} ao abrir`,
        `**Publicação** · ${sentText ?? "pendente"}`,
        `-# ${hint}`,
      ].join("\n")
    )
  );

  const details = block(
    "Configuração atual",
    null,
    text(
      [
        `-# Imagens · ${panel.panelSources.length} no painel, ${panel.internalSources.length} no ticket · Cor · ${colorName(panel.color)}`,
        `-# Limite por pessoa · ${panel.maxPerUser === 0 ? "sem limite" : panel.maxPerUser} · Motivo ao abrir · ${yesNo(panel.askReason)}`,
        `-# Reivindicação automática · ${onOff(panel.autoClaim)} · Painel staff · ${onOff(panel.staff.enabled)}`,
      ].join("\n")
    )
  );

  const actions = block(
    null,
    null,
    row(["**Prévia do painel**", "-# Veja como os membros enxergam o painel."], `tcfg_prev:${panel.id}`, { emoji: EMOJI.lupa }),
    row(["**Gerenciamento**", "-# Renomeie, duplique ou exclua esta central."], `tcfg_go:${panel.id}:gerenciar`, {
      emoji: EMOJI.gear,
    })
  );

  return [header(panel, "geral", ["Visão geral"], ["Estado e gerenciamento"]), state, details, actions, navRow("tcfg_home", `tcfg_manage:${panel.id}`)];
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
      { emoji: EMOJI.edit }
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

  return [header(panel, "aparencia", ["Aparência"], ["Aparência do painel", tokensLine()]), content, navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:aparencia`)];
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
    header(panel, current, [isPanel ? "Aparência" : "Ticket interno", "Imagens"], [isPanel ? "Imagens do painel público" : "Imagens dentro do ticket"]),
    main,
    corner,
    navRow(`tcfg_go:${panel.id}:${section}`, `tcfg_go:${panel.id}:${current}`),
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
            { emoji: EMOJI.edit }
          )
        )
      : block(
          "Select menu",
          null,
          row(["**Texto do menu**", `-# Placeholder · \`${short(panel.placeholder, 40)}\``], `tcfg_m_ph:${panel.id}`, {
            emoji: EMOJI.edit,
          })
        );

  return [header(panel, "abertura", ["Abertura"], ["Como o ticket é aberto"]), mode, detail, navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:abertura`)];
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
        { emoji: EMOJI.edit }
      )
    );
    return [
      header(panel, "opcoes", ["Conteúdo do ticket"], ["Aberto pelo botão", tokensLine()]),
      content,
      navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:opcoes`),
    ];
  }

  const list = block(
    `Opções do menu · ${panel.options.length}/${MAX_OPTIONS}`,
    "Escolha uma opção para editar.",
    text(
      panel.options
        .map(
          (o, i) =>
            `${i + 1}. ${optionEmoji(o) ? `${o.emoji.trim()} ` : ""}**${short(o.label, 30)}**${o.description ? ` · ${short(o.description, 40)}` : ""}`
        )
        .join("\n")
    ),
    inRow(
      new StringSelectMenuBuilder()
        .setCustomId(`tcfg_o_pick:${panel.id}`)
        .setPlaceholder("Editar uma opção...")
        .addOptions(panel.options.slice(0, 25).map(optionSelectItem))
    )
  );

  const manage = block(
    null,
    null,
    actionRow(
      ["**Nova opção**", `-# Adicione uma opção ao menu (${panel.options.length}/${MAX_OPTIONS}).`],
      `tcfg_o_add:${panel.id}`,
      "Adicionar",
      { style: ButtonStyle.Success, disabled: panel.options.length >= MAX_OPTIONS }
    ),
    row(["**Remover opções**", "-# Escolha várias para remover de uma vez."], `tcfg_go:${panel.id}:opcoes_remover`, {
      emoji: EMOJI.trash,
      style: ButtonStyle.Danger,
      disabled: panel.options.length <= 1,
    })
  );

  return [
    header(panel, "opcoes", ["Opções do menu"], ["Categorias de atendimento", tokensLine()]),
    list,
    manage,
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:opcoes`),
  ];
}

function buildSecOpcoesRemover(panel) {
  const content = block(
    "Remover opções",
    "A remoção acontece assim que você escolher. O painel precisa manter pelo menos uma opção.",
    inRow(
      new StringSelectMenuBuilder()
        .setCustomId(`tcfg_o_rm:${panel.id}`)
        .setPlaceholder("Escolha as opções para remover...")
        .setMinValues(1)
        .setMaxValues(Math.max(1, Math.min(panel.options.length - 1, 25)))
        .addOptions(panel.options.slice(0, 25).map(optionSelectItem))
    )
  );
  return [header(panel, "opcoes_remover", ["Opções do menu", "Remover"], ["Escolha o que sai do menu"]), content, navRow(`tcfg_go:${panel.id}:opcoes`)];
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
    header(panel, "opcoes", ["Opções do menu", plain(opt.label, 30)], ["Editar opção", tokensLine()]),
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
      { emoji: EMOJI.edit }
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
        .setPlaceholder("Arquivar após inatividade...")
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
    header(panel, "interno", ["Ticket interno"], ["Dentro do tópico", tokensLine()]),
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
        `-# Estado · ${onOff(panel.showAuthorLine)}`,
      ],
      `tcfg_i_authorline:${panel.id}`,
      panel.showAuthorLine
    ),
    switchRow(
      [
        "**Linha \"Opção selecionada\"**",
        "-# Mostra qual categoria o membro escolheu.",
        `-# Estado · ${onOff(panel.showOptionLine)}`,
      ],
      `tcfg_i_optline:${panel.id}`,
      panel.showOptionLine
    ),
    switchRow(
      [
        "**Rodapé do ticket**",
        "-# Nome do painel, número e quando foi aberto.",
        `-# Estado · ${onOff(panel.showTicketFooter)}`,
      ],
      `tcfg_i_footer:${panel.id}`,
      panel.showTicketFooter
    )
  );
  return [
    header(panel, "interno_exibicao", ["Ticket interno", "Exibição"], ["O que aparece dentro do tópico"]),
    content,
    navRow(`tcfg_go:${panel.id}:interno`, `tcfg_go:${panel.id}:interno_exibicao`),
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
        `-# Estado · ${onOff(panel.autoClaim)}`,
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
      { emoji: EMOJI.edit }
    ),
    row(["**Cor ao assumir**", `-# Barra lateral da mensagem de assumido · ${colorName(panel.claimedColor)}`], `tcfg_color:${panel.id}:claimedColor`, {
      emoji: EMOJI.brush,
    })
  );

  return [
    header(panel, "reivindicacao", ["Reivindicação"], [
      "Quando a equipe assume o ticket",
      tokensLine(),
      "Variáveis: {staff} {user} {server} {tempo_atual} (horário do Discord, só vale aqui)",
    ]),
    content,
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:reivindicacao`),
  ];
}

// ---------- Mensagens do sistema ----------

function buildSecSucesso(panel) {
  const open = block(
    null,
    null,
    row(
      [
        "### Ao abrir o ticket",
        "**Textos da confirmação**",
        `-# Título · \`${short(panel.successTitle)}\``,
        `-# Mensagem · \`${short(panel.successMessage, 60)}\``,
      ],
      `tcfg_su_text:${panel.id}`,
      { emoji: EMOJI.edit }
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
  );

  const close = block(
    null,
    null,
    row(
      [
        "### Ao finalizar o ticket",
        "**Textos e botão da confirmação**",
        `-# Título · \`${short(panel.closeConfirmTitle)}\``,
        `-# Mensagem · \`${short(panel.closeConfirmMessage, 60)}\``,
        `-# Botão · \`${short(panel.closeConfirmButtonLabel, 30)}\``,
      ],
      `tcfg_cc_text:${panel.id}`,
      { emoji: EMOJI.edit }
    ),
    row(["**Cor da confirmação**", `-# Barra lateral · ${colorName(panel.closeConfirmColor)}`], `tcfg_color:${panel.id}:closeConfirmColor`, {
      emoji: EMOJI.brush,
    })
  );

  const limit = block(
    null,
    null,
    row(
      [
        "### Limite de tickets atingido",
        "**Textos do aviso**",
        `-# Título · \`${short(panel.limitTitle)}\``,
        `-# Mensagem · \`${short(panel.limitMessage, 60)}\``,
      ],
      `tcfg_lim_text:${panel.id}`,
      { emoji: EMOJI.edit }
    ),
    row(["**Cor do aviso**", `-# Barra lateral · ${colorName(panel.limitColor)}`], `tcfg_color:${panel.id}:limitColor`, {
      emoji: EMOJI.brush,
    })
  );

  return [
    header(panel, "sucesso", ["Mensagens do sistema"], ["Confirmação ao abrir, ao finalizar e aviso de limite", tokensLine()]),
    open,
    close,
    limit,
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:sucesso`),
  ];
}

// ---------- Cargos ----------

function buildSecCargos(panel) {
  const attend = new RoleSelectMenuBuilder()
    .setCustomId(`tcfg_r_attend:${panel.id}`)
    .setPlaceholder("Cargos que podem assumir e finalizar...")
    .setMinValues(0)
    .setMaxValues(10);
  if (panel.attendRoles.length) attend.setDefaultRoles(...panel.attendRoles.slice(0, 10));

  const mention = new RoleSelectMenuBuilder()
    .setCustomId(`tcfg_r_mention:${panel.id}`)
    .setPlaceholder("Cargos marcados quando abrir um ticket...")
    .setMinValues(0)
    .setMaxValues(10);
  if (panel.mentionRoles.length) mention.setDefaultRoles(...panel.mentionRoles.slice(0, 10));

  const attendBlock = block(
    "Atendimento",
    "Quem pode assumir e finalizar os tickets.",
    text(`**Atual** · ${rolesText(panel.attendRoles)}`),
    inRow(attend),
    inRow(labelButton(`tcfg_r_reset:${panel.id}:attend`, "Restaurar padrão", { disabled: !panel.custom.attendRoles }))
  );

  const mentionBlock = block(
    "Marcações",
    "Quem é chamado quando um ticket é aberto.",
    text(`**Atual** · ${rolesText(panel.mentionRoles)}`),
    inRow(mention),
    inRow(labelButton(`tcfg_r_reset:${panel.id}:mention`, "Restaurar padrão", { disabled: !panel.custom.mentionRoles }))
  );

  return [
    header(panel, "cargos", ["Equipe e cargos"], ["Padrão do painel"]),
    attendBlock,
    mentionBlock,
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:cargos`),
  ];
}

// ---------- Regras e limites ----------

function buildSecRegras(panel) {
  const content = block(
    "Como os tickets funcionam",
    "O liga/desliga do painel fica no canto do cabeçalho.",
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
        `-# Estado · ${onOff(panel.askReason)}`,
      ],
      `tcfg_g_reason:${panel.id}`,
      panel.askReason
    ),
    switchRow(
      [
        "**Confirmar antes de finalizar**",
        "-# A equipe confirma antes do tópico ser excluído.",
        `-# Estado · ${onOff(panel.confirmClose)}`,
      ],
      `tcfg_g_confirm:${panel.id}`,
      panel.confirmClose
    )
  );

  return [header(panel, "regras", ["Regras e limites"], ["Limite, motivo e confirmação"]), content, navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:regras`)];
}

// ---------- Publicação ----------

function buildSecPublicacao(panel, guild) {
  const sendSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`tcfg_s_send:${panel.id}`)
    .setPlaceholder("Escolha o canal do painel...")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);

  const sentLines = panel.sent.length
    ? panel.sent
        .slice(-6)
        .map(
          (r) =>
            `• <#${r.channelId}> · [abrir mensagem](https://discord.com/channels/${guild?.id ?? panel.guildId}/${r.channelId}/${r.messageId})`
        )
        .join("\n")
    : "-# Nenhuma mensagem enviada ainda.";

  const send = block(
    "Painel público",
    "Escolha onde os membros abrirão tickets. O painel enviado se atualiza sozinho quando você edita a configuração.",
    inRow(sendSelect)
  );

  const sent = block(
    `Mensagens enviadas · ${panel.sent.length}`,
    null,
    text(sentLines),
    inRow(
      labelButton(`tcfg_s_refresh:${panel.id}`, "Atualizar enviados", { disabled: !panel.sent.length, emoji: EMOJI.reload }),
      labelButton(`tcfg_s_clear:${panel.id}`, "Apagar enviados", { style: ButtonStyle.Danger, disabled: !panel.sent.length })
    )
  );

  const edit = block(
    "Edição do painel",
    null,
    row(["**Aparência**", "-# Textos, cor e imagens do painel."], `tcfg_go:${panel.id}:aparencia`, { emoji: EMOJI.brush }),
    row(["**Abertura**", "-# Select menu ou botão."], `tcfg_go:${panel.id}:abertura`, { emoji: EMOJI.gear }),
    row(["**Ticket interno**", "-# Mensagem dentro do tópico."], `tcfg_go:${panel.id}:interno`, { emoji: EMOJI.edit }),
    row(["**Mensagens do sistema**", "-# Abrir, finalizar e limite."], `tcfg_go:${panel.id}:sucesso`, { emoji: EMOJI.more }),
    row(["**Prévia completa**", "-# Veja como os membros enxergam o painel."], `tcfg_prev:${panel.id}:panel`, { emoji: EMOJI.lupa })
  );

  send.addSeparatorComponents(sep()).addTextDisplayComponents(text(`**Mensagens enviadas · ${panel.sent.length}**\n${sentLines}`));
  send.addActionRowComponents(
    inRow(
      labelButton(`tcfg_s_refresh:${panel.id}`, "Reenviar edição", { disabled: !panel.sent.length }),
      labelButton(`tcfg_s_clear:${panel.id}`, "Apagar enviados", { style: ButtonStyle.Danger, disabled: !panel.sent.length })
    )
  );

  return [header(panel, "publicacao", ["Publicação"]), send, edit, navRow(`tcfg_manage:${panel.id}`)];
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
    row(
      ["**Categorias**", `-# ${panel.mode === "button" ? "Abertura direta, sem escolha de motivo." : `${panel.options.length} motivo(s) de atendimento.`}`],
      `tcfg_go:${panel.id}:opcoes`,
      { emoji: EMOJI.more }
    )
  );
  return [header(panel, "estrutura", ["Estrutura"]), content, navRow(`tcfg_manage:${panel.id}`)];
}

// Painel em container no lugar do modal: canal-base e cargos (sem canal de transcript)
function buildSecCanais(panel, guild) {
  const channel = new ChannelSelectMenuBuilder()
    .setCustomId(`tcfg_i_chan:${panel.id}`)
    .setPlaceholder("Faça uma seleção")
    .setChannelTypes(ChannelType.GuildText);
  if (panel.ticketChannelId && guild?.channels.cache.has(panel.ticketChannelId)) channel.setDefaultChannels(panel.ticketChannelId);

  const roles = (kind, ids) => {
    const menu = new RoleSelectMenuBuilder()
      .setCustomId(`tcfg_r_${kind}:${panel.id}`)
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
  return [header(panel, "canais", ["Estrutura", "Canais e equipe"]), content, navRow(`tcfg_go:${panel.id}:estrutura`)];
}

function buildSecAutomacoes(panel) {
  const content = block(
    "Automações",
    null,
    row(["**Atendimento**", "-# Abertura, avisos e controles."], `tcfg_go:${panel.id}:atendimento`, { emoji: EMOJI.send })
  );
  return [header(panel, "automacoes", ["Automações"]), content, navRow(`tcfg_manage:${panel.id}`)];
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

  return [header(panel, "gerenciar", ["Gerenciar painel"], ["Renomear, duplicar ou excluir"]), content, navRow(`tcfg_manage:${panel.id}`)];
}

function buildDeleteConfirm(panel, open = 0) {
  const content = block(
    `Excluir "${plain(panel.name, 40)}"?`,
    "Esta ação não pode ser desfeita.",
    text(
      [
        `Serão apagados: as configurações, ${plural(panel.panelSources.length + panel.internalSources.length, "imagem enviada", "imagens enviadas")} e ${plural(panel.sent.length, "mensagem do painel", "mensagens do painel")}.`,
        open ? `-# Existem ${plural(open, "ticket aberto", "tickets abertos")}: eles continuam funcionando com as configurações padrão.` : "",
      ]
        .filter(Boolean)
        .join("\n")
    ),
    inRow(
      labelButton(`tcfg_x_delok:${panel.id}`, "Confirmar exclusão", { style: ButtonStyle.Danger }),
      labelButton(`tcfg_go:${panel.id}:gerenciar`, "Cancelar")
    )
  );

  const title = box().addTextDisplayComponents(
    text(`## ${plain(panel.name, 50)}\n${crumbLine(["Moderação", "Tickets", plain(panel.name, 50), "Excluir"])}`)
  );
  return [title, content];
}

// ---------- Painel staff ----------

function staffToggleItem(panel, key) {
  const t = STAFF_TOGGLES[key];
  const on = Boolean(panel.staff[key]);
  return switchRow([`**${t.title}**`, `-# ${t.desc}`, `-# Estado · ${onOff(on)}`], `tcfg_sp_tg:${panel.id}:${key}`, on);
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
    .setPlaceholder("Escolha a categoria da call...")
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
    .setPlaceholder("Opções ativas no menu...")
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
    "Opções do menu",
    "Mencionar autor, adicionar e remover são só da staff; criar call é da staff e do autor.",
    inRow(optionSelect)
  );

  const edit = block("Editar textos e ajustes", "Tudo é configurável: textos, nomes, emojis, cores e permissões.", inRow(tabSelect));

  return [
    header(panel, "painelstaff", ["Painel staff"], ["Botão cinza que surge quando o ticket é assumido"]),
    top,
    menu,
    edit,
    navRow(`tcfg_manage:${panel.id}`, `tcfg_go:${panel.id}:painelstaff`),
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
          .setPlaceholder("Formato da mensagem...")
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
      header(panel, key, ["Painel staff", tab.title], [
        tab.hint,
        tokensLine(),
        "Texto vazio no modal = padrão · - (traço) = sem texto (nos campos opcionais)",
      ]),
      container,
      navRow(`tcfg_go:${panel.id}:painelstaff`, `tcfg_go:${panel.id}:${key}`),
    ];
  };
}

// ---------- Editor de mensagem ----------
const line = (title, hint, id, emoji, style) => row([`**${title}**`, `-# ${hint}`], id, { emoji, style });

const MESSAGES = [
  ["interno", "Boas-vindas", "Exibida quando o ticket é aberto"],
  ["aparencia", "Painel público", "Mensagem de abertura no canal"],
  ["reivindicacao", "Ticket assumido", "Quando a equipe assume"],
  ["ed_success", "Confirmação de abertura", "Aviso para quem abriu"],
  ["ed_close", "Finalizar ticket", "Confirmação antes de excluir"],
  ["ed_limit", "Limite atingido", "Aviso de limite por pessoa"],
];

function editor(panel, { id, title, trail, color, images, content, media, interactions, preview, back }) {
  const head = box()
    .addTextDisplayComponents(text(`### ${title} · Editor\n${crumbLine(["Moderação", "Tickets", plain(panel.name, 30), ...trail, "Editor"])}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text(`Container · **1/1** · Layout · **Container** · Cor · **${colorName(panel[color]).toLowerCase()}** · Imagem · **${images || "não"}**`));

  const body = box()
    .addTextDisplayComponents(text("### Editar mensagem\n-# Escolha o que quer mudar."))
    .addSeparatorComponents(sep())
    .addActionRowComponents(
      inRow(
        new StringSelectMenuBuilder()
          .setCustomId(`tcfg_sect:${panel.id}:ed`)
          .setPlaceholder("Escolha a mensagem ou aviso...")
          .addOptions(MESSAGES.map(([value, label, description]) => ({ value, label, description, default: value === id })))
      )
    )
    .addSeparatorComponents(sep())
    .addSectionComponents(line("Conteúdo", "Texto configurado", content, EMOJI.edit));
  if (media) body.addSectionComponents(line("Mídia", images ? `${images} imagem(ns)` : "Sem imagem", media, EMOJI.gallery));
  const colorId = color === "color" ? `tcfg_a_color:${panel.id}` : `tcfg_color:${panel.id}:${color}`;
  body.addSectionComponents(line("Aparência", colorName(panel[color]), colorId, EMOJI.brush));
  if (interactions) body.addSectionComponents(line("Interações", interactions[0], interactions[1], EMOJI.gear));
  if (preview) {
    body.addSeparatorComponents(sep());
    body.addSectionComponents(line("Prévia completa", "Confira a mensagem, as imagens e os botões antes de publicar.", `tcfg_prev:${panel.id}:${preview}`, EMOJI.lupa));
  }
  return [head, body, navRow(`tcfg_go:${panel.id}:${back}`)];
}

const edPanel = (p) => editor(p, { id: "aparencia", title: "Painel público", trail: ["Publicação"], color: "color", images: p.panelSources.length,
  content: `tcfg_a_text:${p.id}`, media: `tcfg_a_images:${p.id}`, interactions: ["Botão ou select menu", `tcfg_go:${p.id}:abertura`], preview: "panel", back: "publicacao" });
const edInternal = (p) => editor(p, { id: "interno", title: "Boas-vindas do ticket", trail: ["Publicação"], color: "internalColor", images: p.internalSources.length,
  content: `tcfg_i_text:${p.id}`, media: `tcfg_i_images:${p.id}`, interactions: ["Linhas exibidas no ticket", `tcfg_go:${p.id}:interno_exibicao`], preview: "interno", back: "publicacao" });
const edSuccess = (p) => editor(p, { id: "ed_success", title: "Confirmação de abertura", trail: ["Mensagens"], color: "successColor",
  content: `tcfg_su_text:${p.id}`, interactions: [p.successButtonEnabled ? "Botão para o ticket" : "Sem botão", `tcfg_su_toggle:${p.id}`], preview: "system", back: "sucesso" });
const edClose = (p) => editor(p, { id: "ed_close", title: "Finalizar ticket", trail: ["Mensagens"], color: "closeConfirmColor", content: `tcfg_cc_text:${p.id}`, preview: "system", back: "sucesso" });
const edLimit = (p) => editor(p, { id: "ed_limit", title: "Limite atingido", trail: ["Mensagens"], color: "limitColor", content: `tcfg_lim_text:${p.id}`, preview: "system", back: "sucesso" });

function edClaimed(panel) {
  const blocks = editor(panel, { id: "reivindicacao", title: "Ticket assumido", trail: ["Automações"], color: "claimedColor", content: `tcfg_c_text:${panel.id}`, preview: "claimed", back: "automacoes" });
  blocks[1].addSectionComponents(switchRow(["**Reivindicação automática**", "-# Assume quando a equipe escreve."], `tcfg_c_auto:${panel.id}`, panel.autoClaim));
  return blocks;
}

// Atendimento: mensagens e avisos agrupados, cada bloco no seu container
function buildAtendimento(panel) {
  const head = box()
    .addTextDisplayComponents(text(`### Atendimento\n${crumbLine(["Moderação", "Tickets", plain(panel.name, 30), "Atendimento"])}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(`Menu em **${panel.mode === "button" ? "botão" : "dropdown"}** · reivindicação **${panel.autoClaim ? "ligada" : "desligada"}** · painel staff **${panel.staff.enabled ? "ligado" : "desligado"}**.`)
    );
  const first = (title, name, hint, id, emoji) =>
    row([`### ${title}`, `**${name}**`, `-# ${hint}`], id, { emoji, style: ButtonStyle.Primary });
  const open = box().addSectionComponents(
    first("Abertura e equipe", "Mensagem de boas-vindas", "Conteúdo exibido quando o ticket é aberto.", `tcfg_go:${panel.id}:interno`, EMOJI.edit)
  );
  const notices = box().addSectionComponents(
    first("Avisos", "Confirmação de abertura", "Mostrada a quem abriu o ticket.", `tcfg_go:${panel.id}:ed_success`, EMOJI.edit),
    line("Finalizar ticket", "Confirmação antes de excluir.", `tcfg_go:${panel.id}:ed_close`, EMOJI.edit),
    line("Limite atingido", "Aviso de limite por pessoa.", `tcfg_go:${panel.id}:ed_limit`, EMOJI.edit)
  );
  const team = box().addSectionComponents(
    first("Controles", "Ticket assumido", "Mensagem e reivindicação automática.", `tcfg_go:${panel.id}:reivindicacao`, EMOJI.edit),
    line("Painel staff", "Botões da equipe no ticket.", `tcfg_go:${panel.id}:painelstaff`, EMOJI.gear),
    line("Regras e limites", "Limite, motivo e confirmação.", `tcfg_go:${panel.id}:regras`, EMOJI.gear)
  );
  return [head, open, notices, team, navRow(`tcfg_go:${panel.id}:automacoes`)];
}

function buildMessages(panel) {
  const content = block(
    "Mensagens do sistema",
    null,
    line("Confirmação de abertura", "Depois de abrir o ticket.", `tcfg_go:${panel.id}:ed_success`, EMOJI.edit),
    line("Finalizar ticket", "Antes de excluir o tópico.", `tcfg_go:${panel.id}:ed_close`, EMOJI.edit),
    line("Limite atingido", "Aviso de limite por pessoa.", `tcfg_go:${panel.id}:ed_limit`, EMOJI.edit)
  );
  return [header(panel, "sucesso", ["Publicação", "Mensagens"]), content, navRow(`tcfg_go:${panel.id}:publicacao`)];
}

const SECTIONS = {
  estrutura: buildSecEstrutura,
  canais: buildSecCanais,
  cargos: buildSecCanais,
  automacoes: buildSecAutomacoes,
  aparencia: buildSecAparencia,
  imagens_painel: buildSecImagensPainel,
  imagens_interno: buildSecImagensInterno,
  abertura: buildSecAbertura,
  opcoes: buildSecOpcoes,
  opcoes_remover: buildSecOpcoesRemover,
  interno: buildSecInterno,
  interno_exibicao: buildSecInternoExibicao,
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
