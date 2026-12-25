// Telas do sistema Emojis do /menu (ids "emos:")
const {
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SectionBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require("discord.js");
const { textLabel, uploadLabel, modal } = require("./modalHelpers");
const { countSlots, markup, emojiUrl, NAME_MAX } = require("../utils/emojis/emojis");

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
const header = (name, desc) => text(`## ${name}\n-# Painel › Servidor › Emojis\n${desc}`);
const back = (id) => new ActionRowBuilder().addComponents(btn(id, null, E.back));
const slots = (guild, emojis) => {
  const s = countSlots(guild, emojis);
  return `Estáticos: \`${s.still}/${s.limit}\` · Animados: \`${s.animated}/${s.limit}\``;
};

function home(guild, emojis) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Emojis", "Cuide dos emojis do servidor."))
    .addSeparatorComponents(sep())
    .addSectionComponents(
      section("**Importar**\n-# Envie no chat e o bot adiciona", btn("emos:imp", "Importar", E.import)),
      section("**Adicionar**\n-# Até 10 arquivos de uma vez", btn("emos:add", "Adicionar", E.add)),
      section(`**Coleção**\n-# ${slots(guild, emojis)}`, btn("emos:open", "Abrir", E.open))
    );
  return [container, back("back_comunidade")];
}

const lines = (s) => [
  ...s.added.slice(-8).map((a) => `- ${a.markup} **${a.name}** · ${a.adjusted ? "redimensionado" : "original"}`),
  ...s.failed.slice(-3).map((f) => `- Falhou · ${f}`),
].join("\n");

function importing(session, free) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Recebendo emojis", "Solte aqui no canal: emoji, figurinha, imagem, GIF ou link."))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(
        `Entraram: \`${session.added.length}\` · Falharam: \`${session.failed.length}\`\n` +
          `Vagas: \`${free.free}\` estáticas · \`${free.freeAnimated}\` animadas\n` +
          `Nome usado: **${session.name || "o original"}**`
      )
    );
  if (session.added.length || session.failed.length) container.addTextDisplayComponents(text(lines(session)));
  container
    .addSeparatorComponents(sep())
    .addSectionComponents(
      section(`**Terminou?**\n-# Sem envios, fecha <t:${Math.floor(session.expiresAt / 1000)}:R>`, btn("emos:stop", "Parar", null, ButtonStyle.Danger))
    );
  return [container];
}

function ended(session, free, reason) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Coleta finalizada", reason))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text(
        `**Resumo**\nNovos: \`${session.added.length}\`\nFalhas: \`${session.failed.length}\`\n` +
          `Vagas livres: \`${free.free}\` estáticas · \`${free.freeAnimated}\` animadas`
      )
    );
  if (session.added.length || session.failed.length) container.addSeparatorComponents(sep()).addTextDisplayComponents(text(lines(session)));
  container.addSeparatorComponents(sep()).addSectionComponents(section("**Nova rodada**\n-# Receber mais pelo chat", btn("emos:imp", "Importar mais", E.import)));
  return [container, back("emos:home")];
}

function saved(guild, emojis, result) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header(result.added.length ? "Envio concluído" : "Nada foi adicionado", slots(guild, emojis)))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text(lines(result) || "Nenhum arquivo recebido."))
    .addSeparatorComponents(sep())
    .addSectionComponents(
      section("**Mais arquivos**\n-# Envie outra leva", btn("emos:add", "Adicionar", E.add)),
      section("**Coleção**\n-# Ver o que já está no servidor", btn("emos:open", "Abrir", E.open))
    );
  return [container, back("emos:home")];
}

function list(guild, emojis, page = 0) {
  const pages = Math.max(1, Math.ceil(emojis.length / PAGE));
  const current = Math.min(Math.max(page, 0), pages - 1);
  const slice = [...emojis].reverse().slice(current * PAGE, (current + 1) * PAGE);
  const container = new ContainerBuilder()
    .addTextDisplayComponents(header("Coleção", slots(guild, emojis)))
    .addSeparatorComponents(sep());
  if (!slice.length) {
    container.addTextDisplayComponents(text("Ainda não há emojis."));
  } else {
    container
      .addTextDisplayComponents(
        text(slice.map((e, i) => `\`${current * PAGE + i + 1}\` ${markup(e)} **\`:${e.name}:\`** · ${e.animated ? "Animado" : "Estático"}`).join("\n"))
      )
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`emos:del:${current}`)
            .setPlaceholder("Excluir emoji")
            .addOptions(
              slice.map((e, i) => {
                const option = { label: `${current * PAGE + i + 1}. ${e.name}`.slice(0, 100), value: e.id };
                // emoji indisponível (servidor perdeu impulso) não pode ir na opção: o Discord recusa a tela
                if (e.available !== false) option.emoji = { id: e.id, name: e.name, animated: Boolean(e.animated) };
                return option;
              })
            )
        )
      );
  }
  const nav = back("emos:home");
  if (pages > 1) {
    nav.addComponents(
      btn(`emos:page:${current - 1}`, "Anterior", E.back).setDisabled(current <= 0),
      btn(`emos:page:${current + 1}`, "Próximo", E.next).setDisabled(current >= pages - 1)
    );
  }
  return [container, nav];
}

function confirm(emoji) {
  return [
    new ContainerBuilder()
      .addTextDisplayComponents(header("Excluir emoji?", `**\`:${emoji.name}:\`** será apagado do servidor. Não dá para desfazer.`))
      .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(emojiUrl(emoji))))
      .addActionRowComponents(
        new ActionRowBuilder().addComponents(
          btn(`emos:delok:${emoji.id}`, "Excluir", null, ButtonStyle.Danger),
          btn("emos:open", "Cancelar")
        )
      ),
  ];
}

const importModal = () =>
  modal(
    "emos:m:imp",
    "Importar emojis",
    textLabel({ id: "name", label: "Nome dos emojis", description: "Opcional · vazio mantém o nome original", max: NAME_MAX })
  );

const addModal = (free) =>
  modal(
    "emos:m:add",
    "Novo emoji",
    textLabel({ id: "name", label: "Nome", description: "Opcional · vazio usa o nome do arquivo", max: NAME_MAX }),
    uploadLabel({
      id: "file",
      label: "Arquivos",
      description: `PNG, JPG, GIF ou WEBP · vagas: ${free.free} estáticas, ${free.freeAnimated} animadas`,
      max: 10,
      required: true,
    })
  );

module.exports = { home, importing, ended, saved, list, confirm, importModal, addModal };
