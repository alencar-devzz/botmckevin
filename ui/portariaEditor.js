const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ActionRowBuilder,
} = require("discord.js");
const { buildBackButton } = require("./backButton");
const { addFormatSelect, buildEditorOverview } = require("./msgEditorKit");
const { FIELDS, GREETING_KINDS, thumbLabel, resolveSettings } = require("../utils/portariaSettings");
const { colorName, MAX_IMAGES } = require("../utils/ticketSettings");

// Editor da mensagem da Portaria (boas-vindas, saídas e DM), no mesmo estilo do /mensagem:
// seletor da parte no topo, ícones à direita, setas entre separadores e a prévia logo abaixo delas.
// IDs: port_edpart:<kind> (seletor) · port_edgo:<kind>:<parte> (setas) · port_edback:<kind> (voltar)
// Os botões de editar levam "port_xxx:<kind>:<parte>" e, ao salvar, a tela volta para a mesma parte.

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

const E = {
  pencil: { name: "pencil4", id: "1579704719960580226" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  brush: { name: "brush", id: "1576685999700967456" },
  palette: { name: "palette", id: "1579377343821254716" },
  search: { name: "search", id: "1576686122501808438" },
  left: { name: "left2", id: "1576686022643814480" },
  right: { name: "right2", id: "1576686028587012217" },
  gear: { name: "settings2", id: "1579714999436185761" },
  clock: { name: "clock", id: "1576686104747442348" },
  more: { name: "more", id: "1576686110333992990" },
  chat: { name: "pencil4", id: "1579704719960580226" },
};

const iconBtn = (customId, emoji) =>
  new ButtonBuilder().setCustomId(customId).setEmoji(emoji).setStyle(ButtonStyle.Secondary);

// Opções do select de formato (Container ou Texto), no mesmo estilo do "Formato do bloco" do /mensagem
const FORMAT_OPTIONS = [
  { value: "container", label: "Container", desc: "Caixa com miniatura, imagens e separadores" },
  { value: "text", label: "Texto", desc: "Mensagem comum, só texto" },
];

const KIND_TITLES = { welcome: "Boas-vindas", leave: "Saídas", dm: "DM de boas-vindas" };
const PART_ORDER = ["text", "media", "look"];
const PARTS = {
  text: ["Texto", () => "Título, mensagem e rodapé"],
  media: ["Mídia", () => "Imagens e miniatura"],
  look: ["Aparência", (kind) => (GREETING_KINDS.includes(kind) ? "Formato, cor e apagar sozinha" : "Formato e cor")],
};

function short(value, max = 70) {
  if (!value) return "Não definida";
  const clean = String(value).replaceAll("`", "'").replaceAll("\n", " ");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function formatDelay(seconds) {
  if (!seconds) return "Não apaga";
  if (seconds < 60) return `${seconds}s`;
  const min = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${min}min ${rest}s` : `${min}min`;
}

// Seletor da parte da mensagem (também aparece na tela da aba, para abrir o editor).
// A primeira opção é o Resumo (tela inicial do editor, valor "hub")
function partSelectMenu(kind, current) {
  const at = current ?? "hub";
  return new StringSelectMenuBuilder()
    .setCustomId(`port_edpart:${kind}`)
    .setPlaceholder("Escolha a parte da mensagem para editar")
    .addOptions([
      { label: "Resumo", description: "Situação da mensagem", value: "hub", default: at === "hub" },
      ...PART_ORDER.map((value) => ({
        label: PARTS[value][0],
        description: PARTS[value][1](kind),
        value,
        default: value === at,
      })),
    ]);
}

const partSelect = (kind, current) => new ActionRowBuilder().addComponents(partSelectMenu(kind, current));

// Rodapé: separadores, setas lado a lado e, logo abaixo, a prévia (igual ao /mensagem)
function addPartFooter(container, kind, part, sub) {
  const at = PART_ORDER.indexOf(part);
  container.addSeparatorComponents(divider());
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      iconBtn(`port_edgo:${kind}:${PART_ORDER[at - 1] ?? "hub"}`, E.left),
      iconBtn(`port_edgo:${kind}:${PART_ORDER[at + 1] ?? part}`, E.right).setDisabled(at >= PART_ORDER.length - 1)
    )
  );
  container.addSeparatorComponents(divider());
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text("**Prévia da mensagem**\n-# Veja o resultado completo antes de publicar."))
      .setButtonAccessory(iconBtn(`port_prev:${kind}`, E.search))
  );
  container.addTextDisplayComponents(text(`-# ${KIND_TITLES[kind]}  ·  Parte ${at + 1} de ${PART_ORDER.length}  ·  ${sub}`));
  return container;
}

const row = (...components) => new ActionRowBuilder().addComponents(...components);
const section = (content, accessory) =>
  new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(accessory);

// Tela inicial do editor (abre ao clicar em "Editar" na aba). Mesmo molde do /mensagem:
// cabeçalho com o resumo, container "Editar mensagem" com o seletor, uma linha por parte com o ícone à direita e a prévia.
function buildEditorHub(guild, config, kind) {
  const f = FIELDS[kind];
  const settings = resolveSettings(kind, config);
  const isContainer = settings.style === "container";
  const layout = isContainer ? "Container" : "Texto";

  const customText = [f.title, f.message, f.footer].some((field) => config[field] != null);
  const textSub = customText ? "Texto configurado" : "Texto padrão";
  const mediaSub = settings.images.length
    ? `${settings.images.length} de ${MAX_IMAGES} imagens · miniatura: ${thumbLabel(settings.thumb)}`
    : `Sem imagem · miniatura: ${thumbLabel(settings.thumb)}`;
  const lookSub = `${layout} · ${colorName(settings.color)}${
    GREETING_KINDS.includes(kind) ? ` · apagar: ${formatDelay(config[f.delay])}` : ""
  }`;

  // Tela inicial: mesmo Resumo do /mensagem (seletor, informações, áreas e prévia)
  return buildEditorOverview({
    title: `Mensagem · ${KIND_TITLES[kind]}`,
    intro: "-# Edite o que aparece na mensagem. Nada é enviado até você usar o teste.",
    select: partSelectMenu(kind, "hub").setPlaceholder("Escolha o que configurar"),
    infoTitle: "Mensagem",
    infoLines: [
      `**Layout**  \`${layout}\`  ·  **Cor**  \`${colorName(settings.color)}\`  ·  **Imagem**  \`${settings.images.length ? "sim" : "não"}\``,
      `**Texto**  \`${textSub}\``,
      `**Imagens**  \`${mediaSub}\``,
      `**Aparência**  \`${lookSub}\``,
    ],
    items: [
      { title: "Conteúdo", sub: textSub, id: `port_edgo:${kind}:text` },
      { title: "Mídia", sub: mediaSub, id: `port_edgo:${kind}:media` },
      { title: "Aparência", sub: lookSub, id: `port_edgo:${kind}:look` },
    ],
    preview: { id: `port_prev:${kind}` },
    footer: [new ButtonBuilder().setCustomId(`port_edback:${kind}`).setLabel("Voltar").setStyle(ButtonStyle.Secondary)],
  });
}

function buildEditorPanel(guild, config, kind, part) {
  const current = PART_ORDER.includes(part) ? part : "text";
  const f = FIELDS[kind];
  const settings = resolveSettings(kind, config);
  const isContainer = settings.style === "container";

  const head = new ContainerBuilder()
    .addTextDisplayComponents(text(`## ${PARTS[current][0]} · ${KIND_TITLES[kind]}`))
    .addSeparatorComponents(divider())
    .addActionRowComponents(partSelect(kind, current));

  const body = [];

  if (current === "text") {
    const show = (value, fallback) => (value === "" ? `\`${fallback}\`` : `\`${short(value)}\``);
    const tag = (field) => (config[field] != null ? "" : " (padrão)");
    const atual = new ContainerBuilder()
      .addTextDisplayComponents(
        text(
          [
            "### Texto atual",
            `**Título:** ${show(settings.title, "Sem título")}${tag(f.title)}`,
            `**Mensagem:** ${show(settings.message, "Sem mensagem")}${tag(f.message)}`,
            `**Rodapé:** ${show(settings.footer, "Sem rodapé")}${tag(f.footer)}`,
            "-# Markdown do Discord funciona normalmente.",
          ].join("\n")
        )
      )
      .addActionRowComponents(
        row(new ButtonBuilder().setCustomId(`port_msg:${kind}:text`).setLabel("Editar texto").setStyle(ButtonStyle.Primary))
      );

    const vars = new ContainerBuilder().addSectionComponents(
      section(
        "### Variáveis\n-# Veja o que pode usar no título, na mensagem e no rodapé.",
        iconBtn(`port_vars:${kind}:text`, E.more)
      )
    );
    addPartFooter(vars, kind, "text", `${(settings.message ?? "").length} caracteres na mensagem`);
    body.push(atual, vars);
  }

  if (current === "media") {
    const media = new ContainerBuilder()
      .addSectionComponents(
        section(
          `**Imagens**  \`${settings.images.length} de ${MAX_IMAGES}\`\n-# Arquivo enviado ou link. Use {imagem} no texto para escolher o lugar.`,
          iconBtn(`port_img:${kind}:media`, E.gallery)
        )
      )
      .addSectionComponents(
        section(
          `**Miniatura**  \`${thumbLabel(settings.thumb)}\`\n-# Imagem pequena ao lado do texto. Só no formato Container.`,
          iconBtn(`port_thumb:${kind}:media`, E.gallery).setDisabled(!isContainer)
        )
      );
    addPartFooter(media, kind, "media", `${settings.images.length} imagem(ns) · miniatura: ${thumbLabel(settings.thumb)}`);
    body.push(media);
  }

  if (current === "look") {
    const look = new ContainerBuilder();
    addFormatSelect(look, {
      customId: `port_fmt:${kind}:look`,
      current: settings.style,
      options: FORMAT_OPTIONS,
      hint: "Container permite miniatura, imagens e separadores. Texto é uma mensagem comum.",
    });
    look.addSeparatorComponents(divider());
    look.addSectionComponents(
      section(
        `**Cor**  \`${colorName(settings.color)}\`\n-# Cor da barra lateral da mensagem (formato Container).`,
        iconBtn(`port_color:${kind}:look`, E.palette)
      )
    );
    if (GREETING_KINDS.includes(kind)) {
      look.addSectionComponents(
        section(
          `**Apagar sozinha**  \`${formatDelay(config[f.delay])}\`\n-# Apaga a mensagem depois de um tempo.`,
          iconBtn(`port_delay:${kind}:look`, E.clock)
        )
      );
    }
    addPartFooter(look, kind, "look", `${isContainer ? "Container" : "Texto"} · ${colorName(settings.color)}`);
    body.push(look);
  }

  return [head, ...body, buildBackButton(`port_edback:${kind}`)];
}

module.exports = { buildEditorHub, buildEditorPanel, partSelect, PART_ORDER, KIND_TITLES };
