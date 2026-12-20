const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { getPrefix } = require("../utils/getPrefix");
const { getGuildConfig } = require("../database/getGuildConfig");
const BotConfig = require("../database/models/BotConfig");
const {
  ACTIVITY_TYPES,
  PRESENCE_STATUS,
  STREAM_URL,
  CFG_KEY,
  STATUS_TEXT_MAX,
  activeKind,
  statusFields,
  moduleValues,
  getBotConfig,
  saveBotConfig,
  applyPresence,
  describePresence,
} = require("../utils/botPresence");
const { buildAparenciaPanel } = require("../ui/aparencia");
const {
  buildImageModal,
  buildPrefixoModal,
  buildNomeModal,
} = require("../ui/aparenciaModals");
const { canConfigureSystem } = require("../utils/access");

const EPHEMERAL = MessageFlags.Ephemeral;

// Só administradores e a equipe podem mexer na aparência do bot
async function guard(interaction) {
  const member = interaction.member;
  const allowed = await canConfigureSystem(member, "aparencia");
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar a aparência do bot.",
    flags: EPHEMERAL,
  });
  return false;
}

const warn = (interaction, content) =>
  interaction.followUp({ content, flags: EPHEMERAL }).catch(() => {});

// ---------- estados (sempre lidos na hora, então os painéis se atualizam sozinhos) ----------

async function imageState(client) {
  await client.user.fetch().catch(() => {}); // o banner só vem nesse fetch
  return {
    hasAvatar: Boolean(client.user.avatar),
    hasBanner: Boolean(client.user.banner),
    avatarURL: client.user.displayAvatarURL({ extension: "png", size: 256 }),
    bannerURL: client.user.bannerURL({ size: 1024 }) ?? null,
  };
}

async function summaryState(interaction) {
  return {
    prefix: await getPrefix(interaction.guild.id),
    name: interaction.client.user.username,
    statusText: describePresence(interaction.client),
    ...(await imageState(interaction.client)),
  };
}

// Painel único (tudo lido na hora). open = item do menu expansível que fica aberto; waiting = campo esperando texto no chat.
async function mainView(interaction, { open = null, waiting = null } = {}) {
  const cfg = await getBotConfig();
  return buildAparenciaPanel({ ...(await summaryState(interaction)), cfg }, { open, waiting });
}

// ---------- Status: texto digitado no chat (sem modal) ----------

const INPUT_TIME_MS = 60_000;
const CANCEL_WORDS = /^(cancelar|cancel)$/i;
const CLEAR_WORDS = /^(remover|limpar|apagar|-)$/i;

// Um coletor por pessoa: abrir outro (ou clicar em outro botão) cancela o anterior
const pendingInput = new Map();

function cancelPendingInput(userId) {
  const collector = pendingInput.get(userId);
  if (!collector) return;
  pendingInput.delete(userId);
  collector.stop("replaced");
}

// Espera a próxima mensagem da pessoa no canal e salva no campo escolhido do status ativo
async function captureStatusText(interaction, kind, fieldInfo) {
  const { client, user } = interaction;
  const channel = interaction.channel ?? (await client.channels.fetch(interaction.channelId).catch(() => null));
  if (!channel?.createMessageCollector) {
    await warn(interaction, "Não consegui ler suas mensagens neste canal. Abra o menu em um canal de texto do servidor.");
    return interaction.editReply({ components: await mainView(interaction, { open: "status" }) }).catch(() => {});
  }

  const collector = channel.createMessageCollector({
    filter: (m) => m.author.id === user.id,
    max: 1,
    time: INPUT_TIME_MS,
  });
  pendingInput.set(user.id, collector);

  const restore = async () => interaction.editReply({ components: await mainView(interaction, { open: "status" }) }).catch(() => {});

  collector.on("collect", async (message) => {
    if (pendingInput.get(user.id) === collector) pendingInput.delete(user.id);
    const raw = message.content.trim();
    message.delete().catch(() => {}); // some com a mensagem do chat (precisa de Gerenciar Mensagens)

    if (!raw || CANCEL_WORDS.test(raw)) return restore();

    // o status pode ter mudado enquanto esperava
    const cfg = await getBotConfig();
    if (activeKind(cfg) !== kind) return restore();

    let value = raw;
    if (!fieldInfo.required && CLEAR_WORDS.test(raw)) {
      value = null;
    } else if (value.length > STATUS_TEXT_MAX) {
      await warn(interaction, `Texto muito grande: use até ${STATUS_TEXT_MAX} caracteres.`);
      return restore();
    } else if (fieldInfo.field === "url" && !STREAM_URL.test(value)) {
      await warn(interaction, "Link inválido. Use um link do Twitch ou do YouTube (ex: https://twitch.tv/seucanal).");
      return restore();
    }

    const values = { ...moduleValues(cfg), [fieldInfo.field]: value };
    const saved = await saveBotConfig({
      [CFG_KEY[fieldInfo.field]]: value,
      [`presenceModules.${kind}`]: values,
    });
    await applyPresence(client, saved);
    return restore();
  });

  collector.on("end", async (_collected, reason) => {
    if (pendingInput.get(user.id) === collector) pendingInput.delete(user.id);
    if (reason === "time") await restore(); // acabou o tempo: volta ao painel normal
  });
}

// Chamado pelo menu principal (select "Aparência e prefixo")
async function openAparencia(interaction) {
  if (!(await guard(interaction))) return;
  const components = await mainView(interaction);
  // Já estamos numa mensagem efêmera (voltou do menu principal e escolheu de novo): edita no lugar
  // em vez de abrir outra mensagem.
  if (interaction.message?.flags?.has(MessageFlags.Ephemeral)) {
    return interaction.update({ components });
  }
  return interaction.reply({ components, flags: MessageFlags.IsComponentsV2 | EPHEMERAL });
}

// ---------- botões ----------

async function handleAparenciaButton(interaction) {
  if (!(await guard(interaction))) return;
  const [action, arg] = interaction.customId.split(":");
  const { client } = interaction;

  switch (action) {
    // Painéis antigos ainda abertos: voltam para o painel único
    case "apar_back":
    case "apar_open":
      return interaction.update({ components: await mainView(interaction) });

    // ----- avatar / banner -----
    case "apar_avatar_set":
      return interaction.showModal(buildImageModal("avatar"));
    case "apar_banner_set":
      return interaction.showModal(buildImageModal("banner"));

    case "apar_avatar_del":
    case "apar_banner_del": {
      const kind = action === "apar_avatar_del" ? "avatar" : "banner";
      await interaction.deferUpdate();
      try {
        if (kind === "avatar") await client.user.setAvatar(null);
        else await client.user.setBanner(null);
        await saveBotConfig({ [kind]: null });
      } catch (err) {
        console.error(`[APARENCIA] Erro ao remover ${kind}:`, err);
        await warn(interaction, `Não consegui remover o ${kind} agora. Tente novamente em instantes.`);
      }
      return interaction.editReply({ components: await mainView(interaction, { open: "avatar" }) });
    }

    // ----- prefixo / nome -----
    case "apar_prefixo_set": {
      const prefix = await getPrefix(interaction.guild.id);
      return interaction.showModal(buildPrefixoModal(prefix));
    }

    case "apar_nome_set":
      return interaction.showModal(buildNomeModal(client.user.username));

    // ----- status (um módulo por tipo; só um ativo por vez) -----
    case "apar_st_on": {
      cancelPendingInput(interaction.user.id);
      const cfg = await getBotConfig();
      // só ativa se não houver outro ativo (o botão já vem travado; isto protege painéis antigos abertos)
      if (!activeKind(cfg) && ACTIVITY_TYPES[arg]) {
        const saved = (cfg.presenceModules ?? {})[arg] ?? {};
        const next = await saveBotConfig({
          presenceActivity: arg,
          presenceName: saved.name ?? null,
          presenceState: saved.state ?? null,
          presenceUrl: saved.url ?? null,
        });
        await applyPresence(client, next);
      }
      return interaction.update({ components: await mainView(interaction, { open: "status" }) });
    }

    case "apar_st_off": {
      cancelPendingInput(interaction.user.id);
      const cfg = await getBotConfig();
      const kind = activeKind(cfg);
      if (kind && kind === arg) {
        // guarda o que estava preenchido para quando ele for ativado de novo
        const next = await saveBotConfig({
          [`presenceModules.${kind}`]: moduleValues(cfg),
          presenceActivity: "none",
          presenceName: null,
          presenceState: null,
          presenceUrl: null,
        });
        await applyPresence(client, next);
      }
      return interaction.update({ components: await mainView(interaction, { open: "status" }) });
    }

    case "apar_st_edit": {
      cancelPendingInput(interaction.user.id);
      const cfg = await getBotConfig();
      const kind = activeKind(cfg);
      const fieldInfo = kind ? statusFields(kind).find((f) => f.field === arg) : null;
      if (!fieldInfo) return interaction.update({ components: await mainView(interaction, { open: "status" }) });

      await interaction.update({ components: await mainView(interaction, { open: "status", waiting: arg }) });
      return captureStatusText(interaction, kind, fieldInfo);
    }

    default:
      return;
  }
}

// ---------- selects ----------

async function handleAparenciaSelect(interaction) {
  if (!(await guard(interaction))) return;

  // Seletor de tipo: ativa o escolhido (desativando o anterior, e guardando o que estava preenchido) ou desativa tudo
  if (interaction.customId === "apar_status_tipo") {
    const value = interaction.values[0];
    if (value !== "none" && !ACTIVITY_TYPES[value]) return;
    cancelPendingInput(interaction.user.id);
    const cfg = await getBotConfig();
    const current = activeKind(cfg);
    if (value !== (current ?? "none")) {
      const modules = current ? { [`presenceModules.${current}`]: moduleValues(cfg) } : {};
      const saved = value === "none" ? {} : (cfg.presenceModules ?? {})[value] ?? {};
      const next = await saveBotConfig({
        ...modules,
        presenceActivity: value,
        presenceName: saved.name ?? null,
        presenceState: saved.state ?? null,
        presenceUrl: saved.url ?? null,
      });
      await applyPresence(interaction.client, next);
    }
    return interaction.update({ components: await mainView(interaction, { open: "status" }) });
  }

  if (interaction.customId === "apar_status_presenca") {
    const value = interaction.values[0];
    if (!PRESENCE_STATUS[value]) return;
    cancelPendingInput(interaction.user.id);
    const cfg = await saveBotConfig({ presenceStatus: value });
    await applyPresence(interaction.client, cfg);
    return interaction.update({ components: await mainView(interaction, { open: "status" }) });
  }
}

// ---------- modais ----------

// Avatar / banner: aceita upload ou link
async function handleImageModal(interaction, kind) {
  await interaction.deferUpdate(); // baixar e enviar a imagem pode demorar
  const { client } = interaction;

  const file = interaction.fields.getUploadedFiles("file", false)?.first();
  const link = interaction.fields.getTextInputValue("link").trim();

  let source = null;
  if (file) {
    if (file.contentType && !file.contentType.startsWith("image/")) {
      return warn(interaction, "Envie um arquivo de imagem válido (png, jpg, gif ou webp).");
    }
    source = file.url;
  } else if (link) {
    if (!/^https?:\/\/\S+$/i.test(link)) {
      return warn(interaction, "Link inválido. Use um link que começa com http:// ou https://");
    }
    source = link;
  } else {
    return warn(interaction, "Envie uma imagem ou informe o link de uma imagem.");
  }

  try {
    if (kind === "avatar") await client.user.setAvatar(source);
    else await client.user.setBanner(source);
    await saveBotConfig({ [kind]: source });
  } catch (err) {
    console.error(`[APARENCIA] Erro ao definir ${kind}:`, err);
    await warn(
      interaction,
      "Não consegui definir essa imagem (o Discord limita trocas frequentes ou a imagem não é aceita). Tente outra."
    );
  }

  return interaction.editReply({ components: await mainView(interaction, { open: "avatar" }) });
}

async function handleAparenciaModal(interaction) {
  if (!(await guard(interaction))) return;
  const { customId, client } = interaction;
  const field = (id) => interaction.fields.getTextInputValue(id).trim();

  switch (customId) {
    case "apar_modal_avatar":
      return handleImageModal(interaction, "avatar");

    case "apar_modal_banner":
      return handleImageModal(interaction, "banner");

    case "apar_modal_prefixo": {
      const prefix = field("prefixo");
      if (!prefix || /\s/.test(prefix)) {
        return interaction.reply({
          content: "O prefixo não pode ficar vazio nem ter espaços.",
          flags: EPHEMERAL,
        });
      }
      const config = await getGuildConfig(interaction.guild.id);
      config.prefix = prefix;
      await config.save();
      return interaction.update({ components: await mainView(interaction, { open: "prefixo" }) });
    }

    case "apar_modal_nome": {
      const name = field("nome");
      if (name.length < 2) {
        return interaction.reply({
          content: "O nome precisa ter pelo menos 2 caracteres.",
          flags: EPHEMERAL,
        });
      }
      await interaction.deferUpdate();
      try {
        await client.user.setUsername(name);
        await BotConfig.findByIdAndUpdate("global", { $set: { name } }, { upsert: true });
      } catch (err) {
        console.error("[APARENCIA] Erro ao definir nome:", err);
        await warn(
          interaction,
          "Não foi possível alterar o nome agora (o Discord limita trocas de nome com frequência)."
        );
      }
      return interaction.editReply({ components: await mainView(interaction, { open: "nome" }) });
    }

    default:
      return;
  }
}

module.exports = {
  openAparencia,
  handleAparenciaButton,
  handleAparenciaSelect,
  handleAparenciaModal,
};
