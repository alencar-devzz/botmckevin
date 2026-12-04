const { MessageFlags } = require("discord.js");
const ui = require("../ui/figurinhas");
const store = require("../utils/figurinhas/store");
const { startImporter, finishImporter } = require("../utils/figurinhas/importer");
const { startRename, startDelete } = require("../utils/figurinhas/bulk");
const { getPrefix, DEFAULT_PREFIX } = require("../utils/getPrefix");
const {
  MAX_FILE_BYTES,
  canManage,
  stickerLimit,
  checkName,
  checkDescription,
  makeTags,
  reasonOf,
  downloadFile,
  createSticker,
} = require("../utils/figurinhas/stickers");

const V2 = MessageFlags.IsComponentsV2;
const EPHEMERAL = MessageFlags.Ephemeral;
const NO_MENTIONS = { parse: [] };

const notice = (content) => ({ components: ui.buildNotice(content), flags: V2 | EPHEMERAL, allowedMentions: NO_MENTIONS });

// Valida o painel e a pessoa antes de qualquer ação. Devolve a sessão, ou null se já respondeu.
async function guard(interaction, sid) {
  const session = store.get(sid);

  if (!session) {
    // Painel antigo (o bot reiniciou ou ele já se encerrou): vira "encerrado" em vez de ficar com botões mortos
    if (interaction.isMessageComponent()) {
      let prefix = DEFAULT_PREFIX;
      try {
        prefix = await getPrefix(interaction.guildId);
      } catch {
        // usa o padrão
      }
      await interaction.update({ components: ui.buildClosed("gone", prefix), flags: V2, allowedMentions: NO_MENTIONS }).catch(() => {});
    } else {
      await interaction.reply(notice("Este painel não está mais ativo. Abra outro com o comando de figurinhas.")).catch(() => {});
    }
    return null;
  }

  if (interaction.user.id !== session.userId) {
    await interaction.reply(notice(`Este painel é de <@${session.userId}>. Abra o seu com o comando de figurinhas.`)).catch(() => {});
    return null;
  }

  if (!canManage(interaction.member)) {
    await interaction.reply(notice("Você não tem mais permissão para usar este painel.")).catch(() => {});
    return null;
  }

  store.touch(session);
  return session;
}

const render = (session) => ui.renderPayload(session);

// Vagas livres (para avisar antes de abrir o modal de adicionar/importar)
const freeSlots = (session) => stickerLimit(session.guild) - session.stickers.length;

async function openModal(interaction, session, kind) {
  if (kind !== "rename" && freeSlots(session) <= 0) {
    return interaction.reply(notice("Este servidor já usou todas as vagas de figurinhas. Remova alguma antes de adicionar."));
  }
  if (kind === "rename" && !session.stickers.length) {
    return interaction.reply(notice("Não há figurinhas neste servidor para renomear."));
  }
  const build = { add: ui.buildAddModal, import: ui.buildImportModal, rename: ui.buildRenameModal }[kind];
  return interaction.showModal(build(session.id));
}

function goTo(session, view) {
  session.view = view;
  session.page = 0;
  session.pending = null;
  session.notice = null;
}

// ---------- Botões ----------

async function handleFigButton(interaction) {
  const [, action, arg] = interaction.customId.split(":");
  const session = await guard(interaction, interaction.message.id);
  if (!session) return;

  // Durante um lote nada responde; durante a importação só o botão Parar
  if (session.job || (session.importer && !(action === "imp" && arg === "stop"))) {
    return interaction.deferUpdate();
  }

  switch (action) {
    case "go":
      goTo(session, ["list", "remove", "overview"].includes(arg) ? arg : "overview");
      return interaction.update(render(session));

    case "page":
      session.page = ui.clampPage(Number(arg), session.stickers.length);
      return interaction.update(render(session));

    case "add":
      return openModal(interaction, session, "add");

    case "ren":
      return openModal(interaction, session, "rename");

    case "imp":
      if (arg === "stop") {
        await interaction.deferUpdate();
        await finishImporter(session, "stop");
        return interaction.editReply(render(session));
      }
      return openModal(interaction, session, "import");

    case "rmno":
      goTo(session, "remove");
      return interaction.update(render(session));

    case "renno":
      goTo(session, "overview");
      return interaction.update(render(session));

    case "rmok": {
      if (session.pending?.kind !== "remove") {
        goTo(session, "remove");
        return interaction.update(render(session));
      }
      startDelete(session, session.pending.ids);
      return interaction.update(render(session));
    }

    case "renok": {
      if (session.pending?.kind !== "rename") {
        goTo(session, "overview");
        return interaction.update(render(session));
      }
      startRename(session, session.pending.name);
      return interaction.update(render(session));
    }

    default:
      return interaction.deferUpdate();
  }
}

// ---------- Selects ----------

async function handleFigSelect(interaction) {
  const session = await guard(interaction, interaction.message.id);
  if (!session) return;

  if (session.job || session.importer) return interaction.deferUpdate();

  if (interaction.customId === "fig:menu") {
    const value = interaction.values[0];

    if (value === "add" || value === "import" || value === "rename") {
      return openModal(interaction, session, value);
    }
    goTo(session, ["list", "remove", "overview"].includes(value) ? value : "overview");
    return interaction.update(render(session));
  }

  if (interaction.customId === "fig:rmsel") {
    session.pending = { kind: "remove", ids: interaction.values };
    session.view = "remove-confirm";
    session.notice = null;
    return interaction.update(render(session));
  }

  return interaction.deferUpdate();
}

// ---------- Modais ----------

async function handleFigModal(interaction) {
  const [, , kind, sid] = interaction.customId.split(":");
  const session = await guard(interaction, sid);
  if (!session) return;

  if (session.job || session.importer) {
    return interaction.reply(notice("Aguarde a ação em andamento terminar."));
  }

  const name = checkName(interaction.fields.getTextInputValue("name"));
  if (!name.ok) return interaction.reply(notice(name.error));

  // Renomear em massa: só guarda o nome e pede confirmação
  if (kind === "ren") {
    session.pending = { kind: "rename", name: name.value };
    session.view = "rename-confirm";
    session.notice = null;
    return interaction.update(render(session));
  }

  const desc = checkDescription(interaction.fields.getTextInputValue("desc"));
  if (!desc.ok) return interaction.reply(notice(desc.error));
  const tags = makeTags(interaction.fields.getTextInputValue("emoji"), name.value);

  // Importar do Discord: abre a coleta de figurinhas no canal
  if (kind === "imp") {
    startImporter(session, { name: name.value, tags, description: desc.value });
    session.view = "import";
    session.notice = null;
    return interaction.update(render(session));
  }

  // Adicionar uma figurinha enviando o arquivo
  if (kind === "add") {
    const file = interaction.fields.getUploadedFiles("file", true)?.first();
    if (!file) return interaction.reply(notice("Envie o arquivo da figurinha."));
    if ((file.size ?? 0) > MAX_FILE_BYTES) return interaction.reply(notice("O arquivo passa de 512 KiB."));
    if (freeSlots(session) <= 0) return interaction.reply(notice("Este servidor já usou todas as vagas de figurinhas."));

    await interaction.deferUpdate(); // o download e a criação passam dos 3 segundos
    try {
      const buffer = await downloadFile(file.url);
      await createSticker(session.guild, {
        buffer,
        name: name.value,
        tags,
        description: desc.value,
        reason: `Figurinha adicionada por ${session.userTag}`,
      });
      await store.refreshStickers(session);
      session.view = "list";
      session.page = ui.pageCount(session.stickers.length) - 1; // a nova fica no fim da lista
      session.pending = null;
      session.notice = `${ui.CHECK} Figurinha **/${name.value}** adicionada.`;
      return interaction.editReply(render(session));
    } catch (err) {
      console.error("[FIGURINHAS] Falha ao adicionar:", err?.code ?? "", err?.message ?? "");
      return interaction.followUp(notice(`Não consegui adicionar **/${name.value}**: ${reasonOf(err)}.`));
    }
  }

  return interaction.reply(notice("Ação desconhecida."));
}

module.exports = { handleFigButton, handleFigSelect, handleFigModal };
