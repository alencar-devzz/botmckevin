const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  FileBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const { listText, stamp } = require("./format");

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));

// Formato antigo (title + groups): cada linha vira um item da lista
const legacyItems = (groups = []) =>
  groups.flat().map((line) => String(line).replace(/^[•◦]\s*/, "").replaceAll("```", "'"));

// spec = { guild, title, thumbnail, items, gallery, fileName }
//   button:   { text, label, url } linha com texto à esquerda e botão de link à direita, logo depois da lista
//   after:    nós extras mostrados depois da linha do botão (ex.: Antes/Depois)
//   items:    lista de nós (field/group de ./format) que vira a lista em markdown
//   gallery:  nomes de anexos (imagens) mostrados logo abaixo da lista
//   fileName: nome de um anexo (arquivo) mostrado logo abaixo da lista
// Visual: container sem cor, "## Título", lista com marcadores, linha e rodapé "servidor · data".
function buildLogComponents(spec) {
  const container = new ContainerBuilder();
  const items = spec.items ?? legacyItems(spec.groups);

  const body = [`## ${spec.title}`];
  const list = listText(items);
  if (list) body.push(list);

  if (spec.thumbnail) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(body.join("\n")))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(spec.thumbnail))
    );
  } else {
    container.addTextDisplayComponents(text(body.join("\n")));
  }

  if (spec.button?.url) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(spec.button.text))
        .setButtonAccessory(
          new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(spec.button.label).setURL(spec.button.url)
        )
    );
  }
  if (spec.after?.length) container.addTextDisplayComponents(text(listText(spec.after)));

  if (spec.gallery?.length) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        ...spec.gallery.map((name) => new MediaGalleryItemBuilder().setURL(`attachment://${name}`))
      )
    );
  }
  if (spec.fileName) {
    container.addFileComponents(new FileBuilder().setURL(`attachment://${spec.fileName}`));
  }

  const footer = spec.guild?.name ? `${spec.guild.name} · ${stamp(new Date())}` : stamp(new Date());
  container.addSeparatorComponents(new SeparatorBuilder());
  container.addTextDisplayComponents(text(`-# ${footer}`));

  return [container];
}

module.exports = { buildLogComponents };
