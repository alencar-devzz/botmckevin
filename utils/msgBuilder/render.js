const {
  EmbedBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
} = require("discord.js");
const MessageAsset = require("../../database/models/MessageAsset");
const { LIMITS, MSG_LAYOUTS, colorValue, isStored, storedId, hasResponse, responseHasContent, responseSources } = require("./store");

// Monta a mensagem final (Components V2) a partir do rascunho.
// Marcadores no texto: [separador] = linha fina · [separador_largo] = espaço grande · [imagem] = onde a imagem aparece ·
// [botao1], [botao2]... = onde o botão com esse número aparece.
// Nenhum separador é colocado automaticamente: quem monta a mensagem decide onde cada um fica.

// ---------- texto ----------

// Quebra o texto nos marcadores. Devolve itens { type: "text", value }, { type: "sep", large } e,
// com image: true, { type: "image" } (posição da imagem, marcador [imagem]).
// edges: true mantém separadores no começo e no fim do texto (quem monta a mensagem decide onde eles ficam).
// Sem as opções, o comportamento é o antigo (usado por outros sistemas, como o sorteio).
function chunkText(raw, { edges = false, image = false, button = false } = {}) {
  let tokens = image ? "separador_largo|separador|imagem" : "separador_largo|separador";
  if (button) tokens += "|bot[aã]o ?\\d+";
  const parts = String(raw ?? "").split(new RegExp(`\\[(${tokens})\\]`, "i"));
  const items = [];
  parts.forEach((part, i) => {
    if (i % 2 === 0) {
      const value = part.trim();
      if (value) items.push({ type: "text", value });
      return;
    }
    const name = part.toLowerCase();
    if (name === "imagem") {
      items.push({ type: "image" });
      return;
    }
    if (!name.startsWith("separador")) {
      items.push({ type: "button", index: Number(name.replace(/\D/g, "")) - 1 });
      return;
    }
    const large = name === "separador_largo";
    const last = items[items.length - 1];
    if (!last && !edges) return; // sem separador no começo
    if (last && last.type === "sep") {
      last.large = last.large || large;
      return;
    }
    items.push({ type: "sep", large });
  });
  if (!edges) while (items.length && items[items.length - 1].type === "sep") items.pop();
  return items;
}

const textLength = (raw) => chunkText(raw, { image: true, button: true }).reduce((n, item) => n + (item.type === "text" ? item.value.length : 0), 0);
const totalTextLength = (blocks) => blocks.reduce((n, b) => n + textLength(b.text), 0);

const blockHasContent = (b) => Boolean(textLength(b.text) || b.image || b.buttons?.length);

// ---------- emoji de botão ----------

// Aceita emoji unicode ou personalizado (<:nome:id> / <a:nome:id>)
function parseEmoji(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return { value: null };
  const custom = v.match(/^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/);
  if (custom) return { value: { animated: Boolean(custom[1]), name: custom[2], id: custom[3] } };
  const unicode = /^(?:\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}]*|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)$/u;
  if (unicode.test(v)) return { value: v };
  return { error: true };
}

// ---------- arquivos ----------

async function loadAssets(sources, withData) {
  const ids = [...new Set(sources.filter(isStored).map(storedId))];
  if (!ids.length) return new Map();
  let query = MessageAsset.find({ _id: { $in: ids } });
  if (!withData) query = query.select("-data");
  const docs = await query;
  return new Map(docs.map((d) => [String(d._id), d]));
}

const STYLES = {
  secondary: ButtonStyle.Secondary,
  primary: ButtonStyle.Primary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

// ---------- bloco ----------

function buildBlock(block, bi, media, ctx) {
  const layout = MSG_LAYOUTS[block.layout] ? block.layout : "box";
  const large = Boolean(block.wide);
  const image = media(block.image, `bloco${bi + 1}-imagem`);
  const thumb = layout === "image" ? null : media(block.thumb, `bloco${bi + 1}-miniatura`);

  const sep = (isLarge) => {
    ctx.count += 1;
    return new SeparatorBuilder().setDivider(true).setSpacing(isLarge ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);
  };

  const content = [];

  // botões
  const makeButton = ({ btn, index }) => {
    const button = new ButtonBuilder();
    const label = String(btn.label ?? "").trim();
    if (label) button.setLabel(label.slice(0, 80));
    const emoji = parseEmoji(btn.emoji).value;
    if (emoji) button.setEmoji(emoji);

    if (btn.url) return button.setStyle(ButtonStyle.Link).setURL(btn.url);

    // sem link: botão com resposta ou decorativo.
    //  msg:r:<id>     resposta de mensagem publicada (guardada no banco)
    //  msg:pv:<b>:<i> resposta na prévia (lê o rascunho de quem clicou)
    //  msg:deco:...   decorativo (o clique não faz nada)
    const published = ctx.responseIds?.get(`${bi}:${index}`);
    let customId = `msg:deco:${bi}:${index}`;
    if (published) customId = `msg:r:${published}`;
    else if (hasResponse(btn)) customId = `msg:pv:${bi}:${index}`;
    return button.setStyle(STYLES[btn.style] ?? ButtonStyle.Secondary).setCustomId(customId);
  };
  const makeRow = (list) => {
    ctx.count += 1 + list.length;
    return new ActionRowBuilder().addComponents(...list.map(makeButton));
  };
  // Texto com o botão à direita (no lugar do texto simples que já foi contado)
  const beside = (textDisplay, item) => {
    ctx.count += 2; // seção + botão
    return new SectionBuilder().addTextDisplayComponents(textDisplay).setButtonAccessory(makeButton(item));
  };

  const buttons = (block.buttons ?? []).map((btn, index) => ({ btn, index })).filter(({ btn }) => btn.label || btn.emoji);
  const marked = new Set(); // botões já posicionados por [botaoN]

  // texto (a miniatura vai ao lado do primeiro trecho de texto).
  // Não há separador automático: só aparecem os que foram escritos no texto.
  const gallery = () => {
    ctx.count += 2; // galeria + item
    return new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(image));
  };
  let imagePlaced = false;
  // posição da imagem principal definida na aba Mídia: acima do texto (padrão: abaixo)
  if (image && layout === "box" && block.imagePos === "above") {
    imagePlaced = true;
    content.push(gallery());
  }
  if (layout !== "image" && layout !== "embed") {
    let sectionUsed = false;
    let pending = []; // marcadores seguidos formam uma linha só
    const flush = () => {
      while (pending.length) content.push(makeRow(pending.splice(0, 5)));
    };
    for (const item of chunkText(block.text, { edges: true, image: true, button: true })) {
      if (item.type === "button") {
        const found = buttons.find(({ index }) => index === item.index);
        if (!found || marked.has(item.index)) {
          if (!found) ctx.warnings.push(`Bloco ${bi + 1}: não existe o botão ${item.index + 1}.`);
          continue;
        }
        marked.add(item.index);
        if (found.btn.place === "side" && !pending.length && content.at(-1) instanceof TextDisplayBuilder) {
          content.push(beside(content.pop(), found));
        } else pending.push(found);
        continue;
      }
      flush();
      if (item.type === "sep") {
        content.push(sep(item.large || large));
      } else if (item.type === "image") {
        // marcador [imagem] antigo: ignorado (a posição agora vem da aba Mídia)
      } else if (thumb && !sectionUsed) {
        sectionUsed = true;
        ctx.count += 3; // seção + texto + miniatura
        content.push(
          new SectionBuilder()
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(item.value))
            .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb))
        );
      } else {
        ctx.count += 1;
        content.push(new TextDisplayBuilder().setContent(item.value));
      }
    }
    flush();
    if (thumb && !sectionUsed) ctx.warnings.push(`Bloco ${bi + 1}: a miniatura só aparece quando há texto.`);
  }

  // imagem principal abaixo do texto (a não ser que tenha sido posta acima)
  if (image && !imagePlaced && layout !== "embed") content.push(gallery());

  // Botões sem marcador: seguem a posição escolhida no modal (no Embed todos ficam embaixo)
  const free = buttons.filter(({ index }) => !marked.has(index));
  const at = (place) => free.filter(({ btn }) => btn.place === place);
  const inside = free.filter(({ btn }) => !["top", "text", "side", "below"].includes(btn.place));
  const below = at("below");

  if (layout !== "embed") {
    // cada botão "ao lado" ocupa um trecho de texto livre; sem texto sobrando, vai para o final
    for (const item of at("side")) {
      const i = content.findIndex((c) => c instanceof TextDisplayBuilder);
      if (i >= 0) content[i] = beside(content[i], item);
      else {
        inside.push(item);
        ctx.warnings.push(`Bloco ${bi + 1}: não há texto livre para o botão ${item.index + 1} ficar ao lado.`);
      }
    }
    // "abaixo do texto": depois do último texto (ou no começo, se não houver texto)
    if (at("text").length) {
      const last = content.findLastIndex((c) => c instanceof TextDisplayBuilder || c instanceof SectionBuilder);
      content.splice(last + 1, 0, makeRow(at("text")));
    }
    if (at("top").length) content.unshift(makeRow(at("top")));
  }

  // Embed clássico: um embed por bloco e os botões numa linha só (sempre embaixo do embed).
  // [separador] e [separador_largo] viram linhas em branco; [imagem] é ignorado (a imagem fica no fim do embed).
  if (layout === "embed") {
    const lines = [];
    for (const item of chunkText(block.text, { edges: true, image: true, button: true })) {
      if (item.type === "text") lines.push(item.value);
      else if (item.type === "sep") lines.push(item.large ? "\u200b\n\u200b" : "\u200b");
    }
    const description = lines.join("\n").slice(0, 4096);
    const hasText = Boolean(textLength(block.text));
    const out = [];
    if (!hasText && !image) {
      ctx.problems.push(`Bloco ${bi + 1}: o formato Embed precisa de texto ou imagem.`);
    } else {
      const embed = new EmbedBuilder();
      if (hasText) embed.setDescription(description);
      const color = colorValue(block.color);
      if (color !== null) embed.setColor(color);
      if (image) embed.setImage(image);
      if (thumb) embed.setThumbnail(thumb);
      out.push(embed);
    }
    if (buttons.length) out.push(makeRow(buttons));
    return out;
  }

  if (layout === "box") {
    const color = colorValue(block.color);
    const container = new ContainerBuilder();
    ctx.count += 1;
    if (color !== null) container.setAccentColor(color);

    const add = (component) => {
      if (component instanceof TextDisplayBuilder) container.addTextDisplayComponents(component);
      else if (component instanceof SeparatorBuilder) container.addSeparatorComponents(component);
      else if (component instanceof SectionBuilder) container.addSectionComponents(component);
      else if (component instanceof MediaGalleryBuilder) container.addMediaGalleryComponents(component);
      else if (component instanceof ActionRowBuilder) container.addActionRowComponents(component);
    };

    content.forEach(add);
    if (inside.length) add(makeRow(inside));
    const out = [container];
    if (below.length) out.push(makeRow(below));
    return out;
  }

  // "solto" e "só imagem": tudo fica solto na mensagem
  const out = [...content];
  const rest = [...inside, ...below];
  if (rest.length) out.push(makeRow(rest));
  return out;
}

// ---------- mensagem inteira ----------

// withData=false não carrega os bytes dos arquivos (serve para o resumo e a checagem de limites).
// responseIds: Map "bloco:botão" -> id da resposta publicada (só na hora de publicar)
async function renderDraft(draft, { withData = false, responseIds = null } = {}) {
  const problems = [];
  const ctx = { count: 0, warnings: [], responseIds, problems };

  const sources = [draft.audio?.source];
  for (const b of draft.blocks) sources.push(b.image, b.thumb);
  const assets = await loadAssets(sources.filter(Boolean), withData);

  const files = [];
  const media = (source, prefix) => {
    if (!source) return null;
    if (!isStored(source)) return source;
    const doc = assets.get(storedId(source));
    if (!doc) {
      problems.push(`Uma imagem salva não foi encontrada (${prefix}). Envie de novo.`);
      return null;
    }
    const name = `${prefix}.${doc.ext}`;
    if (withData) files.push(new AttachmentBuilder(Buffer.from(doc.data), { name }));
    return `attachment://${name}`;
  };

  const built = [];
  let visualBlocks = 0;
  let embedBlocks = 0;
  const respAssets = await loadAssets(
    draft.blocks.flatMap((b) => (b.buttons ?? []).filter(hasResponse).flatMap((x) => responseSources(x.response))),
    false
  );
  draft.blocks.forEach((block, bi) => {
    if (!blockHasContent(block)) return;
    visualBlocks += 1;
    if (block.layout === "embed") embedBlocks += 1;
    built.push(...buildBlock(block, bi, media, ctx));

    // respostas de botão precisam ter conteúdo e arquivos válidos
    (block.buttons ?? []).forEach((x, i) => {
      if (!hasResponse(x) || !(x.label || x.emoji)) return;
      const where = `Bloco ${bi + 1}, botão ${i + 1}`;
      if (!responseHasContent(x.response)) {
        problems.push(`${where}: a resposta está vazia. Adicione texto, imagem ou botão, ou escolha "Sem resposta".`);
      }
      if (responseSources(x.response).some((s) => isStored(s) && !respAssets.has(storedId(s)))) {
        problems.push(`${where}: uma imagem da resposta não foi encontrada. Envie de novo.`);
      }
    });
  });

  // Embed e Componentes V2 não convivem na mesma mensagem do Discord
  const mixed = embedBlocks > 0 && embedBlocks < visualBlocks;
  if (mixed) {
    problems.push("Embed não pode ser misturado com Container ou Apenas imagem na mesma mensagem. Deixe todos os blocos como Embed ou nenhum.");
  }
  const embedMode = embedBlocks > 0 && !mixed;
  const embeds = embedMode ? built.filter((c) => c instanceof EmbedBuilder) : [];
  const components = built.filter((c) => !(c instanceof EmbedBuilder));

  // áudio
  let audio = null;
  if (draft.audio?.source) {
    const doc = assets.get(storedId(draft.audio.source));
    if (!doc) problems.push("O áudio salvo não foi encontrado. Envie de novo.");
    else audio = { name: draft.audio.name || `audio.${doc.ext}`, buffer: withData ? Buffer.from(doc.data) : null };
  }

  if (!visualBlocks && !audio) problems.push("Falta conteúdo: nenhum bloco tem texto, imagem ou botão e não há áudio.");
  if (ctx.count > LIMITS.components) {
    problems.push(`A mensagem passa de ${LIMITS.components} componentes (tem ${ctx.count}). Tire separadores, botões ou blocos.`);
  }

  return {
    components,
    embeds,
    v2: !embedMode, // false: mensagem com embeds (sem a flag de Componentes V2)
    mixed,
    files,
    audio,
    count: ctx.count,
    visualBlocks,
    problems,
    warnings: ctx.warnings,
    ready: problems.length === 0,
  };
}

module.exports = { chunkText, textLength, totalTextLength, blockHasContent, parseEmoji, loadAssets, renderDraft };
