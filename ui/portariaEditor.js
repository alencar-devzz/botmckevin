const { ContainerBuilder, ActionRowBuilder, SectionBuilder, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder } = require("discord.js");
const { partSelectMenu, partHead, addAction, buildEditorHub: buildEditorHubKit, textBox, imageBox, thumbBox, addColorPick, addPartNav, addFormatSelect, iconBtn, backRow, EMOJI } = require("./msgEditorKit");
const { FIELDS, GREETING_KINDS, thumbLabel, resolveSettings } = require("../utils/portariaSettings");
const { colorName, colorToHex, COLOR_PRESETS, MAX_IMAGES } = require("../utils/ticketSettings");

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const section = (content, accessory) => new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(accessory);
const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

// Opções do select de formato (Container ou Texto), no mesmo estilo do "Formato do bloco" do /mensagem
const FORMAT_OPTIONS = [
  { value: "container", label: "Container", desc: "Caixa com miniatura, imagens e separadores" },
  { value: "text", label: "Texto", desc: "Mensagem comum, só texto" },
];

const KIND_TITLES = { welcome: "Boas-vindas", leave: "Saídas", dm: "DM de boas-vindas" };
const PART_ORDER = ["text", "media", "look"];

function formatDelay(seconds) {
  if (!seconds) return "Não apaga";
  if (seconds < 60) return `${seconds}s`;
  const min = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${min}min ${rest}s` : `${min}min`;
}

// Seletor de partes (sem "Resumo": a tela inicial é o Editor). Valor "hub" continua aceito pelo handler.
const partSelectMenu_ = (kind, current) => partSelectMenu(`port_edpart:${kind}`, PART_ORDER, current, { resumeValue: "hub" });
const partSelect = (kind, current) => partSelectMenu_(kind, current);

const goId = (kind) => (part) => `port_edgo:${kind}:${part}`;

function summary(kind, config) {
  const f = FIELDS[kind];
  const settings = resolveSettings(kind, config);
  const isContainer = settings.style === "container";
  const layout = isContainer ? "Container" : "Texto";
  const customText = [f.title, f.message, f.footer].some((field) => config[field] != null);
  const hasImg = settings.images.length > 0;
  const hasThumb = isContainer && settings.thumb && settings.thumb !== "none";
  return {
    f, settings, isContainer, layout, hasImg, hasThumb,
    colorName: colorName(settings.color).toLowerCase(),
    textSub: customText ? "Texto configurado" : "Texto padrão",
    mediaSub: hasImg && hasThumb ? "Imagem principal e miniatura" : hasImg ? "Só a imagem principal" : hasThumb ? "Só a miniatura" : "Nenhuma imagem enviada",
    lookSub: `${layout} · ${colorName(settings.color).toLowerCase()}${GREETING_KINDS.includes(kind) ? ` · apagar: ${formatDelay(config[f.delay])}` : ""}`,
  };
}

// Tela inicial do editor: o Editor do /mensagem
function buildEditorHub(guild, config, kind) {
  const m = summary(kind, config);
  return buildEditorHubKit({
    name: KIND_TITLES[kind],
    trail: ["Portaria", KIND_TITLES[kind]],
    layout: m.layout,
    color: m.colorName,
    image: m.hasImg || m.hasThumb,
    select: partSelectMenu(`port_edpart:${kind}`, PART_ORDER, "home", { placeholder: "Escolha o que configurar", resumeValue: "hub" }),
    items: [
      { part: "text", sub: m.textSub, id: goId(kind)("text") },
      { part: "media", sub: m.mediaSub, id: goId(kind)("media") },
      { part: "look", sub: m.lookSub, id: goId(kind)("look") },
    ],
    previewId: `port_prev:${kind}`,
    backId: `port_edback:${kind}`,
  });
}

function buildEditorPanel(guild, config, kind, part) {
  const current = PART_ORDER.includes(part) ? part : "text";
  const m = summary(kind, config);
  const { f, settings, isContainer } = m;
  const head = partHead(current, KIND_TITLES[kind], partSelect(kind, current));
  const body = [];
  let sub = "";

  if (current === "text") {
    const full = [settings.title, settings.message, settings.footer].filter((x) => x && String(x).trim()).join("\n");
    body.push(
      textBox({
        body: full,
        empty: "Nenhum texto nesta mensagem.",
        info: [
          `Título, mensagem e rodapé  ·  ${config[f.message] != null ? "personalizado" : "padrão"}`,
          "Aceita variáveis como {user} e {server}, além de {separador} e {imagem}.",
          "Markdown do Discord funciona normalmente.",
        ],
        editId: `port_msg:${kind}:text`,
      })
    );
    // Variáveis: o botão + abre a lista e o Voltar dela retorna para esta parte
    addAction(body[body.length - 1], {
      title: "Variáveis",
      desc: "Veja o que pode usar no título, na mensagem e no rodapé.",
      id: `port_vars:${kind}:text`,
      emoji: "more",
    });
    sub = `${(settings.message ?? "").length} caracteres na mensagem`;
  }

  if (current === "media") {
    const principal = imageBox({
      source: settings.images[0] ?? null,
      notes: [`${settings.images.length} de ${MAX_IMAGES} imagens. Use {imagem} no texto para escolher o lugar.`, "Arquivo enviado ou link (png, jpg, gif ou webp)."],
      setId: `port_img:${kind}:media`,
      delId: `port_imgx:${kind}:media`,
    });
    const miniatura = thumbBox({
      source: m.hasThumb ? settings.thumb : null,
      tagText: `\`${thumbLabel(settings.thumb).toLowerCase()}\``,
      notes: ["Fica ao lado do primeiro trecho de texto.", isContainer ? "Pode ser a foto do membro, o ícone do servidor ou um link." : "Só existe no formato Container."],
      setId: `port_thumb:${kind}:media`,
      delId: `port_thumbx:${kind}:media`,
      disabled: !isContainer,
    });
    body.push(principal, miniatura);
    sub = m.mediaSub;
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
    const currentKey = Object.entries(COLOR_PRESETS).find(([, c]) => c.value === settings.color)?.[0];
    addColorPick(look, {
      selectId: `port_cpick:${kind}:look`,
      options: Object.entries(COLOR_PRESETS).map(([value, c]) => ({ label: c.label, value, default: value === (currentKey ?? (settings.color == null ? "none" : null)) })),
      label: m.colorName,
      hint: isContainer ? "Aparece na lateral do bloco." : "A cor só vale no formato Container.",
      hexId: `port_color:${kind}:look`,
      hex: settings.color == null ? null : colorToHex(settings.color).toUpperCase(),
    });
    if (GREETING_KINDS.includes(kind)) {
      look.addSectionComponents(
        section(`**Apagar sozinha**  ·  ${formatDelay(config[f.delay]).toLowerCase()}\n-# Apaga a mensagem depois de um tempo.`, iconBtn(`port_delay:${kind}:look`, { name: "clock", id: "1576686104747442348" }))
      );
    }
    body.push(look);
    sub = m.lookSub;
  }

  addPartNav(body[body.length - 1], {
    order: PART_ORDER,
    current,
    goId: goId(kind),
    previewId: `port_prev:${kind}`,
    info: `${KIND_TITLES[kind]}  ·  ${sub}`,
  });
  return [head, ...body, backRow(goId(kind)("hub"))];
}

module.exports = { buildEditorHub, buildEditorPanel, partSelect, PART_ORDER, KIND_TITLES };
