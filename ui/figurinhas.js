const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SectionBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
} = require("discord.js");
const { textLabel, uploadLabel, modal } = require("./modalHelpers");
const { stickerLimit, formatLabel, stickerUrl, NAME_MAX, DESC_MAX } = require("../utils/figurinhas/stickers");

// Painel do comando n!fig (figurinhas do servidor), em Components V2.
// Regras do layout:
//  - o select principal (com as opções) fica SEMPRE no fim da mensagem, dentro do container dele,
//    depois de todos os outros containers;
//  - voltar/avançar (emojis do /menu) ficam no TOPO do container das listas;
//  - cada figurinha da biblioteca tem o botão "Ver no navegador" logo abaixo dela.
// A mensagem tem no máximo 40 componentes: com 8 figurinhas por página fica em 36 (38 com aviso).
const V2 = MessageFlags.IsComponentsV2;
const PAGE_SIZE = 8;

// Mesmos emojis de voltar/avançar do /menu (ui/categoryPanel.js)
const EMOJI = {
  prev: { name: "left2", id: "1576686022643814480" },
  next: { name: "right2", id: "1576686028587012217" },
};
// Emojis do próprio bot nos botões e nas opções do select
const ICON = {
  home: { name: "home", id: "1576686016629051475" },
  file: { name: "file2", id: "1578546341531885568" },
  more: { name: "more", id: "1576686110333992990" },
  pencil: { name: "pencil3", id: "1578547840253300797" },
  trash: { name: "trash", id: "1576686145683718164" },
  import: { name: "send", id: "1576686091761885218" },
};
const CHECK = "<:check:1576686061860429884>";

const text = (content) => new TextDisplayBuilder().setContent(String(content || "-").slice(0, 3500));
const clip = (value, max) => String(value ?? "").slice(0, max);

const pageCount = (total) => Math.max(1, Math.ceil(total / PAGE_SIZE));
const clampPage = (page, total) => Math.min(Math.max(Number(page) || 0, 0), pageCount(total) - 1);

// ---------- Select principal ----------

const MENU = [
  { value: "overview", label: "Visão geral", description: "Resumo e ações rápidas", emoji: ICON.home },
  { value: "list", label: "Listar", description: "Veja todas as figurinhas", emoji: ICON.file },
  { value: "add", label: "Adicionar", description: "Envie uma nova figurinha", emoji: ICON.more },
  { value: "import", label: "Importar", description: "Envie figurinhas pelo chat", emoji: ICON.import },
  { value: "rename", label: "Renomear", description: "Troque o nome de todas de uma vez", emoji: ICON.pencil },
  { value: "remove", label: "Remover", description: "Escolha e confirme", emoji: ICON.trash },
];

// Qual opção do select representa a tela atual (as que abrem modal nunca ficam marcadas)
function currentMenuValue(session) {
  if (session.job) return session.job.kind === "rename" ? "rename" : "remove";
  switch (session.view) {
    case "overview":
      return "overview";
    case "list":
      return "list";
    case "remove":
    case "remove-confirm":
      return "remove";
    case "import":
      return "import";
    case "rename-confirm":
      return "rename";
    default:
      return null;
  }
}

function menuContainer(session) {
  const current = currentMenuValue(session);
  const busy = Boolean(session.importer || session.job); // durante importação ou lote, só o botão da tela vale

  const select = new StringSelectMenuBuilder()
    .setCustomId("fig:menu")
    .setPlaceholder("Escolha o que gerenciar")
    .setMinValues(1)
    .setMaxValues(1)
    .setDisabled(busy)
    .addOptions(
      MENU.map((o) => ({
        label: o.label,
        description: o.description,
        value: o.value,
        emoji: o.emoji,
        default: o.value === current,
      }))
    );

  return new ContainerBuilder()
    .addTextDisplayComponents(text("## Figurinhas\n-# Servidor › Expressões › Figurinhas"))
    .addActionRowComponents(new ActionRowBuilder().addComponents(select));
}

// ---------- Navegação (topo das listas) ----------

function navRow(page, pages) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`fig:page:${page - 1}`)
      .setEmoji(EMOJI.prev)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 0),
    new ButtonBuilder()
      .setCustomId("fig:idx")
      .setLabel(`${page + 1}/${pages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`fig:page:${page + 1}`)
      .setEmoji(EMOJI.next)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= pages - 1)
  );
}

const pageSlice = (session) => {
  const page = clampPage(session.page, session.stickers.length);
  return {
    page,
    pages: pageCount(session.stickers.length),
    slice: session.stickers.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
  };
};

// ---------- Telas ----------

function section(title, description, button) {
  return new SectionBuilder()
    .addTextDisplayComponents(text(`**${title}**\n${description}`))
    .setButtonAccessory(button);
}

function overviewContainer(session) {
  const total = session.stickers.length;
  const limit = stickerLimit(session.guild);
  const free = Math.max(0, limit - total);

  return new ContainerBuilder()
    .addTextDisplayComponents(
      text(`**Figurinhas do servidor** · ${total}/${limit}\n-# ${free ? `${free} vaga(s) livre(s)` : "Sem vagas livres"} neste servidor.`)
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(
      section(
        "Biblioteca",
        "Confira as figurinhas publicadas.",
        new ButtonBuilder().setCustomId("fig:go:list").setEmoji(ICON.file).setStyle(ButtonStyle.Secondary)
      ),
      section(
        "Nova figurinha",
        "PNG, APNG ou GIF de até 512 KiB.",
        new ButtonBuilder().setCustomId("fig:add").setEmoji(ICON.more).setStyle(ButtonStyle.Primary)
      ),
      section(
        "Importar do Discord",
        "Envie uma ou várias; o bot copia sem recomprimir.",
        new ButtonBuilder().setCustomId("fig:imp").setLabel("Importar").setStyle(ButtonStyle.Primary)
      ),
      section(
        "Renomear em massa",
        "Troque o nome de todas as figurinhas de uma vez.",
        new ButtonBuilder().setCustomId("fig:ren").setEmoji(ICON.pencil).setStyle(ButtonStyle.Secondary)
      ),
      section(
        "Remoção",
        "Selecione uma figurinha e confirme.",
        new ButtonBuilder().setCustomId("fig:go:remove").setEmoji(ICON.trash).setStyle(ButtonStyle.Secondary)
      )
    );
}

function listContainer(session) {
  const { page, pages, slice } = pageSlice(session);

  const container = new ContainerBuilder()
    .addActionRowComponents(navRow(page, pages)) // voltar/avançar no topo
    .addTextDisplayComponents(text(`**Biblioteca** · ${session.stickers.length}`))
    .addSeparatorComponents(new SeparatorBuilder());

  if (!slice.length) {
    container.addTextDisplayComponents(text("-# Nenhuma figurinha no servidor ainda. Use Adicionar ou Importar."));
  }

  slice.forEach((sticker, i) => {
    container.addTextDisplayComponents(
      text(`**${page * PAGE_SIZE + i + 1}.** /${clip(sticker.name, 40)}\n-# ID ${sticker.id} · ${formatLabel(sticker)}`)
    );
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Ver no navegador").setURL(stickerUrl(sticker))
      )
    );
  });

  return container;
}

function removeContainer(session) {
  const { page, pages, slice } = pageSlice(session);

  const container = new ContainerBuilder()
    .addActionRowComponents(navRow(page, pages))
    .addTextDisplayComponents(
      text("**Remoção**\n-# Escolha as figurinhas desta página. A remoção só acontece depois da confirmação.")
    );

  if (!slice.length) {
    return container.addTextDisplayComponents(text("-# Nenhuma figurinha para remover."));
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId("fig:rmsel")
    .setPlaceholder("Selecionar figurinha")
    .setMinValues(1)
    .setMaxValues(slice.length)
    .addOptions(
      slice.map((s) => ({ label: clip(`/${s.name}`, 100), description: `ID ${s.id}`, value: s.id }))
    );

  return container
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(select));
}

function removeConfirmContainer(session) {
  const ids = session.pending?.ids ?? [];
  const items = ids.map((id) => session.stickers.find((s) => s.id === id)).filter(Boolean);

  const cancel = new ButtonBuilder().setCustomId("fig:rmno").setLabel("Cancelar").setStyle(ButtonStyle.Secondary);
  const container = new ContainerBuilder();

  if (!items.length) {
    return container
      .addTextDisplayComponents(text("## Confirmar remoção\n-# Essas figurinhas não existem mais."))
      .addActionRowComponents(new ActionRowBuilder().addComponents(cancel));
  }

  const lines = items.slice(0, 10).map((s) => `• /${clip(s.name, 30)} · ID ${s.id}`);
  if (items.length > 10) lines.push(`-# … e mais ${items.length - 10}`);

  container
    .addTextDisplayComponents(
      text(`## Confirmar remoção\nRemover **${items.length}** figurinha(s) do servidor? Isso não pode ser desfeito.`),
      text(lines.join("\n"))
    )
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        ...items.slice(0, 4).map((s) => new MediaGalleryItemBuilder().setURL(stickerUrl(s)))
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("fig:rmok").setLabel("Remover").setStyle(ButtonStyle.Danger),
        cancel
      )
    );
  return container;
}

function renameConfirmContainer(session) {
  const name = session.pending?.name ?? "";
  const total = session.stickers.length;
  const affected = session.stickers.filter((s) => s.name !== name).length;

  const confirm = new ButtonBuilder()
    .setCustomId("fig:renok")
    .setLabel("Renomear todas")
    .setStyle(ButtonStyle.Primary)
    .setDisabled(!affected);

  return new ContainerBuilder()
    .addTextDisplayComponents(
      text(`## Confirmar renomeação\nTodas as figurinhas do servidor vão passar a se chamar **/${clip(name, NAME_MAX)}**.`),
      text(
        `-# ${affected} de ${total} serão alteradas${total - affected ? ` (${total - affected} já têm esse nome)` : ""}. ` +
          "Os nomes antigos não são guardados, então isso não pode ser desfeito automaticamente."
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        confirm,
        new ButtonBuilder().setCustomId("fig:renno").setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
      )
    );
}

// Uma bolinha por item: cheia (●) quando já foi processado, vazia (○) quando ainda falta
function dots(done, total, max = 20) {
  const size = Math.min(Math.max(total, 1), max);
  const filled = total ? Math.min(size, Math.round((done / total) * size)) : 0;
  return `-# ${[...Array(size)].map((_, i) => (i < filled ? "●" : "○")).join(" ")}`;
}

function jobContainer(session) {
  const job = session.job;
  const title = job.kind === "rename" ? "Renomeando figurinhas" : "Removendo figurinhas";
  const lines = [
    dots(job.done, job.total),
    `**Processadas:** ${job.done}/${job.total} · **Concluídas:** ${job.ok} · **Falhas:** ${job.failed.length}`,
    job.current ? `-# Agora: ${clip(job.current, 60)}` : null,
  ].filter(Boolean);

  const container = new ContainerBuilder().addTextDisplayComponents(text(`## ${title}`), text(lines.join("\n")));
  if (job.failed.length) {
    const last = job.failed.slice(-3).map((f) => `• \`${clip(f.name, 30)}\`: ${clip(f.reason, 100)}`);
    container.addTextDisplayComponents(text(`**Últimas falhas**\n${last.join("\n")}`));
  }
  return container;
}

function importContainer(session) {
  const imp = session.importer;
  const stop = new ButtonBuilder().setCustomId("fig:imp:stop").setLabel("Parar").setStyle(ButtonStyle.Danger);

  const status = [
    `Nome aplicado em todas · **${clip(imp.name, NAME_MAX)}**`,
    `Adicionadas · **${imp.added.length}**${imp.failed.length ? ` · Falhas · **${imp.failed.length}**` : ""}` +
      ` · encerra <t:${Math.floor(imp.expiresAt / 1000)}:R> sem envio`,
    imp.waitUntil > Date.now()
      ? `-# O Discord limitou a criação. Continuo sozinho <t:${Math.ceil(imp.waitUntil / 1000)}:R>.`
      : imp.current
        ? `-# Importando agora: ${clip(imp.current, 60)}`
        : null,
  ].filter(Boolean);

  const container = new ContainerBuilder().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        text(
          "**Envie as figurinhas neste canal**\n" +
            "Pode mandar várias mensagens e várias figurinhas. O bot continua importando até você parar."
        ),
        text(status.join("\n"))
      )
      .setButtonAccessory(stop)
  );

  if (imp.failed.length) {
    const last = imp.failed.slice(-3).map((f) => `• \`${clip(f.name, 30)}\`: ${clip(f.reason, 100)}`);
    container.addTextDisplayComponents(text(`**Últimas falhas**\n${last.join("\n")}`));
  }
  return container;
}

function contentContainer(session) {
  if (session.job) return jobContainer(session);
  switch (session.view) {
    case "list":
      return listContainer(session);
    case "remove":
      return removeContainer(session);
    case "remove-confirm":
      return removeConfirmContainer(session);
    case "rename-confirm":
      return renameConfirmContainer(session);
    case "import":
      return session.importer ? importContainer(session) : overviewContainer(session);
    default:
      return overviewContainer(session);
  }
}

// ---------- Painel completo ----------

// Ordem fixa: aviso (se houver) → conteúdo da tela → container do select principal (sempre por último)
function buildPanel(session) {
  session.page = clampPage(session.page, session.stickers.length);

  const parts = [];
  if (session.notice) parts.push(new ContainerBuilder().addTextDisplayComponents(text(session.notice)));
  parts.push(contentContainer(session));
  parts.push(menuContainer(session));
  return parts;
}

const renderPayload = (session) => ({ components: buildPanel(session), flags: V2, allowedMentions: { parse: [] } });

const closedLines = {
  idle: "Encerrado por inatividade.",
  replaced: "Encerrado porque você abriu outro painel.",
  gone: "Este painel não está mais ativo.",
};

function buildClosed(reason, prefix = "n!") {
  return [
    new ContainerBuilder().addTextDisplayComponents(
      text("## Figurinhas"),
      text(`-# ${closedLines[reason] ?? closedLines.gone} Use \`${prefix}fig\` para abrir de novo.`)
    ),
  ];
}

const buildNotice = (content) => [new ContainerBuilder().addTextDisplayComponents(text(content))];

// Resultado de importação, renomeação em massa ou remoção (vai no aviso do topo do painel)
function buildSummary({ title, ok, failed, skipped = 0 }) {
  const head =
    `${ok ? `${CHECK} ` : ""}**${title}** · ${ok} concluída(s)` +
    `${failed.length ? ` · ${failed.length} falha(s)` : ""}${skipped ? ` · ${skipped} já estavam assim` : ""}`;
  const lines = failed.slice(0, 3).map((f) => `• \`${clip(f.name, 30)}\`: ${clip(f.reason, 100)}`);
  if (failed.length > 3) lines.push(`• … e mais ${failed.length - 3} falha(s)`);
  return [head, ...lines].join("\n");
}

// ---------- Modais ----------

const NAME_FIELD = (label, description) =>
  textLabel({ id: "name", label, description, max: NAME_MAX, min: 2, required: true });

function buildAddModal(sid) {
  return modal(
    `fig:m:add:${sid}`,
    "Adicionar figurinha",
    NAME_FIELD("Nome", "De 2 a 30 caracteres"),
    textLabel({ id: "emoji", label: "Emoji relacionado", description: "Ajuda o Discord a encontrá-la", max: 50, required: true }),
    textLabel({ id: "desc", label: "Descrição", description: `Opcional · até ${DESC_MAX} caracteres`, max: DESC_MAX }),
    uploadLabel({ id: "file", label: "Arquivo", description: "PNG, APNG ou GIF · máximo 512 KiB", required: true })
  );
}

function buildImportModal(sid) {
  return modal(
    `fig:m:imp:${sid}`,
    "Importar figurinhas",
    NAME_FIELD("Nome das figurinhas", "O mesmo nome será aplicado a todas as figurinhas importadas."),
    textLabel({
      id: "emoji",
      label: "Emoji relacionado",
      description: "Opcional · usado na busca do Discord.",
      max: 50,
      value: "✨",
    }),
    textLabel({
      id: "desc",
      label: "Descrição",
      description: "Opcional · aplicada em todas; dados do servidor original não são copiados.",
      max: DESC_MAX,
    })
  );
}

function buildRenameModal(sid) {
  return modal(
    `fig:m:ren:${sid}`,
    "Renomear figurinhas",
    NAME_FIELD("Novo nome", "Todas as figurinhas do servidor passarão a ter este nome.")
  );
}

module.exports = {
  CHECK,
  PAGE_SIZE,
  pageCount,
  clampPage,
  buildPanel,
  renderPayload,
  buildClosed,
  buildNotice,
  buildSummary,
  buildAddModal,
  buildImportModal,
  buildRenameModal,
};
