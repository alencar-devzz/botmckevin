// Telas do sistema Figurinhas do /menu (ids "figs:")
const {
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SectionBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require("discord.js");
const { textLabel, uploadLabel, modal } = require("./modalHelpers");
const { stickerLimit, stickerUrl, formatLabel, NAME_MAX, DESC_MAX } = require("../utils/figurinhas/stickers");

const E = {
  import: { name: "send", id: "1584703531645149194" },
  add: { name: "more", id: "1584706072973938729" },
  open: { name: "file", id: "1584707061382385674" },
  back: { name: "return1", id: "1585448038199988317" },
  next: { name: "next", id: "1585394387024617646" },
};
const PAGE = 10;

const text = (c) => new TextDisplayBuilder().setContent(String(c).slice(0, 3500));
const sep = () => new SeparatorBuilder();
const btn = (id, label, emoji, style = ButtonStyle.Secondary) => {
  const b = new ButtonBuilder().setCustomId(id).setStyle(style);
  if (label) b.setLabel(label);
  if (emoji) b.setEmoji({ ...emoji });
  return b;
};
const section = (content, button) => new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(button);
const header = (name, desc) => text(`## ${name}\n-# Painel › Servidor › Figurinhas\n${desc}`);
const back = (id) => new ActionRowBuilder().addComponents(btn(id, null, E.back));
const slots = (guild, total) => `\`${total}/${stickerLimit(guild)}\` vagas ocupadas`;

function home(guild, total) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Figurinhas", "Cuide das figurinhas do servidor."))
    .addSeparatorComponents(sep())
    .addSectionComponents(
      section("**Importar**\n-# Envie no chat e o bot adiciona", btn("figs:imp", "Importar", E.import)),
      section("**Adicionar**\n-# Até 10 arquivos de uma vez", btn("figs:add", "Adicionar", E.add)),
      section(`**Coleção**\n-# ${slots(guild, total)}`, btn("figs:open", "Abrir", E.open))
    );
  return [container, back("back_comunidade")];
}

const lines = (s) => [
  ...s.added.slice(-5).map((a) => `- **${a.name}** · ${a.adjusted ? "redimensionada" : "original"}`),
  ...s.failed.slice(-3).map((f) => `- Falhou · ${f}`),
].join("\n");

function importing(session, free) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Recebendo figurinhas", "Solte aqui no canal: figurinha, imagem, GIF ou link."))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(`Entraram: \`${session.added.length}\` · Falharam: \`${session.failed.length}\` · Vagas: \`${free}\`\nNome usado: **${session.name}**`)
    );
  if (session.added.length || session.failed.length) container.addTextDisplayComponents(text(lines(session)));
  container
    .addSeparatorComponents(sep())
    .addSectionComponents(
      section(`**Terminou?**\n-# Sem envios, fecha <t:${Math.floor(session.expiresAt / 1000)}:R>`, btn("figs:stop", "Parar", null, ButtonStyle.Danger))
    );
  return [container];
}

function ended(session, free, reason) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Coleta finalizada", reason))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(`**Resumo**\nNovas: \`${session.added.length}\`\nFalhas: \`${session.failed.length}\`\nVagas livres: \`${free}\``)
    );
  if (session.added.length || session.failed.length) container.addSeparatorComponents(sep()).addTextDisplayComponents(text(lines(session)));
  container.addSeparatorComponents(sep()).addSectionComponents(section("**Nova rodada**\n-# Receber mais pelo chat", btn("figs:imp", "Importar mais", E.import)));
  return [container, back("figs:home")];
}

function saved(guild, total, result) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header(result.added.length ? "Envio concluído" : "Nada foi adicionado", slots(guild, total)))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text(lines(result) || "Nenhum arquivo recebido."))
    .addSeparatorComponents(sep())
    .addSectionComponents(
      section("**Mais arquivos**\n-# Envie outra leva", btn("figs:add", "Adicionar", E.add)),
      section("**Coleção**\n-# Ver o que já está no servidor", btn("figs:open", "Abrir", E.open))
    );
  return [container, back("figs:home")];
}

function list(guild, stickers, page = 0) {
  const pages = Math.max(1, Math.ceil(stickers.length / PAGE));
  const current = Math.min(Math.max(page, 0), pages - 1);
  const slice = [...stickers].reverse().slice(current * PAGE, (current + 1) * PAGE);
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Coleção", slots(guild, stickers.length)))
    .addSeparatorComponents(sep());
  if (!slice.length) {
    container.addTextDisplayComponents(text("Ainda não há figurinhas."));
  } else {
    container
      .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...slice.map((s) => new MediaGalleryItemBuilder().setURL(stickerUrl(s)))))
      .addTextDisplayComponents(text(slice.map((s, i) => `\`${current * PAGE + i + 1}\` **${s.name}** · ${formatLabel(s)}`).join("\n")))
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`figs:del:${current}`)
            .setPlaceholder("Excluir figurinha")
            .addOptions(slice.map((s, i) => ({ label: `${current * PAGE + i + 1}. ${s.name}`.slice(0, 100), value: s.id })))
        )
      );
  }
  const nav = back("figs:home");
  if (pages > 1) {
    nav.addComponents(
      btn(`figs:page:${current - 1}`, "Anterior", E.back).setDisabled(current <= 0),
      btn(`figs:page:${current + 1}`, "Próximo", E.next).setDisabled(current >= pages - 1)
    );
  }
  return [container, nav];
}

function confirm(sticker) {
  return [
    new ContainerBuilder()
      .addTextDisplayComponents(header("Excluir figurinha?", `**${sticker.name}** será apagada do servidor. Não dá para desfazer.`))
      .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(stickerUrl(sticker))))
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          btn(`figs:delok:${sticker.id}`, "Excluir", null, ButtonStyle.Danger),
          btn("figs:open", "Cancelar")
        )
      ),
  ];
}

const importModal = () =>
  modal(
    "figs:m:imp",
    "Importar figurinhas",
    textLabel({ id: "name", label: "Nome das figurinhas", description: "De 2 a 30 letras", min: 2, max: NAME_MAX, required: true }),
    textLabel({ id: "emoji", label: "Emoji relacionado", description: "Opcional", max: 50 })
  );

const addModal = (free) =>
  modal(
    "figs:m:add",
    "Nova figurinha",
    textLabel({ id: "name", label: "Nome", description: `Vazio usa o do arquivo · vagas livres: ${free}`, max: NAME_MAX }),
    textLabel({ id: "emoji", label: "Emoji relacionado", description: "Opcional", max: 50 }),
    textLabel({ id: "desc", label: "Descrição", description: "Opcional", max: DESC_MAX }),
    uploadLabel({ id: "file", label: "Arquivos", description: "PNG, APNG, GIF ou imagem", max: 10, required: true })
  );

module.exports = { home, importing, ended, saved, list, confirm, importModal, addModal };
