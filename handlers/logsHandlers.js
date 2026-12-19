const {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { LOG_CATEGORIES } = require("../utils/logs/categories");
const {
  getCategory,
  getAllCategories,
  updateCategory,
  setAllChannels,
  isLogsEnabled,
  setLogsEnabled,
  getStructure,
  setStructure,
  setChannels,
} = require("../utils/logs/store");
const { createAll, createOne } = require("../utils/logs/autoSetup");
const { deliver } = require("../utils/logs/send");
const { userChip, field, group } = require("../utils/logs/format");
const {
  buildLogsPanel,
  buildLogsStructurePanel,
  buildLogsManualPanel,
  buildLogsAdvancedPanel,
  buildLogsStatusPanel,
  buildLogsTestPanel,
  buildLogCategoryPanel,
  buildLogsAllPanel,
} = require("../ui/logs");

const EPHEMERAL = MessageFlags.Ephemeral;

async function guard(interaction) {
  const member = interaction.member;
  const allowed =
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS);
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar os logs.",
    flags: EPHEMERAL,
  });
  return false;
}

const warn = (interaction, content) =>
  interaction.followUp({ content, flags: EPHEMERAL }).catch(() => {});

async function mainPanel(guild) {
  return buildLogsPanel(guild, await getAllCategories(guild.id), await isLogsEnabled(guild.id));
}

// Envia o log de teste de uma categoria; devolve true se foi entregue
function sendTest(guild, user, key, cfg) {
  return deliver(guild, cfg, {
    title: "Teste de log",
    thumbnail: user.displayAvatarURL(),
    items: [
      group("Usuário", [userChip(user)]),
      group("Detalhes", [
        field("Categoria", LOG_CATEGORIES[key].label),
        field("Resultado", "Se você está vendo esta mensagem, os logs desta categoria estão funcionando."),
      ]),
    ],
  });
}

async function statusPanel(guild) {
  return buildLogsStatusPanel(guild, await getAllCategories(guild.id), await isLogsEnabled(guild.id));
}

async function testPanel(guild) {
  return buildLogsTestPanel(guild, await getAllCategories(guild.id));
}

async function manualPanel(guild, options) {
  return buildLogsManualPanel(guild, await getAllCategories(guild.id), await getStructure(guild.id), options);
}

async function advancedPanel(guild) {
  return buildLogsAdvancedPanel(guild, await getAllCategories(guild.id));
}

async function categoryPanel(guild, key) {
  return buildLogCategoryPanel(guild, key, await getCategory(guild.id, key));
}

// Abre o painel de logs (chamado pelo select "Moderação")
async function openLogsPanel(interaction) {
  if (!(await guard(interaction))) return;
  return interaction.update({ components: await mainPanel(interaction.guild) });
}

// O bot precisa conseguir ver e enviar mensagens no canal escolhido
function canSend(channel, guild) {
  return channel?.permissionsFor(guild.members.me)?.has([
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
  ]);
}

// ---------- botões ----------

async function handleLogsButton(interaction) {
  if (!(await guard(interaction))) return;
  const [action, key] = interaction.customId.split(":");
  const { guild } = interaction;

  if (key && !LOG_CATEGORIES[key]) return;

  switch (action) {
    case "logs_back":
      return interaction.update({ components: await mainPanel(guild) });

    case "logs_adv":
      return interaction.update({ components: await advancedPanel(guild) });

    case "logs_all":
      return interaction.update({ components: buildLogsAllPanel(guild) });

    case "logs_master": {
      await setLogsEnabled(guild.id, !(await isLogsEnabled(guild.id)));
      return interaction.update({ components: await mainPanel(guild) });
    }

    case "logs_toggle": {
      const cfg = await getCategory(guild.id, key);
      await updateCategory(guild.id, key, { enabled: !cfg.enabled });
      return interaction.update({ components: await categoryPanel(guild, key) });
    }

    case "logs_bots": {
      const cfg = await getCategory(guild.id, key);
      await updateCategory(guild.id, key, { ignoreBots: !cfg.ignoreBots });
      return interaction.update({ components: await categoryPanel(guild, key) });
    }

    case "logs_clear": {
      await updateCategory(guild.id, key, { channelId: null });
      return interaction.update({ components: await categoryPanel(guild, key) });
    }

    case "logs_test": {
      await interaction.deferUpdate();
      const cfg = await getCategory(guild.id, key);
      const sent = await sendTest(guild, interaction.user, key, cfg);
      await interaction.editReply({ components: await categoryPanel(guild, key) });
      if (!sent) {
        await warn(
          interaction,
          "Não consegui enviar o teste. Confira se o canal existe e se eu tenho permissão para ver e enviar mensagens nele."
        );
      }
      return;
    }

    case "logs_create": {
      await interaction.deferUpdate();
      try {
        const channel = await createOne(
          guild,
          key,
          await getStructure(guild.id),
          interaction.user,
          interaction.channel?.parentId ?? null
        );
        await updateCategory(guild.id, key, { channelId: channel.id, enabled: true });
      } catch (err) {
        console.error("[LOGS] Erro ao criar canal:", err);
        await warn(interaction, "Não consegui criar o canal. Verifique se tenho a permissão Gerenciar Canais.");
      }
      return interaction.editReply({ components: await categoryPanel(guild, key) });
    }

    default:
      return;
  }
}

// ---------- selects ----------

async function handleLogsSelect(interaction) {
  if (!(await guard(interaction))) return;
  const [action, key] = interaction.customId.split(":");
  const { guild } = interaction;

  // Tela inicial: criar automaticamente, configurar manualmente ou ajustes por tipo
  if (action === "logs_home") {
    const chosen = interaction.values[0];
    if (chosen === "auto") return interaction.update({ components: buildLogsStructurePanel() });
    if (chosen === "manual") return interaction.update({ components: await manualPanel(guild) });
    if (chosen === "status") return interaction.update({ components: await statusPanel(guild) });
    if (chosen === "test") return interaction.update({ components: await testPanel(guild) });
    if (chosen === "advanced") return interaction.update({ components: await advancedPanel(guild) });
    return;
  }

  // Criação automática: escolheu a estrutura, o bot cria tudo
  if (action === "logs_structure") {
    const structure = interaction.values[0] === "forum" ? "forum" : "channels";
    await interaction.deferUpdate();
    const created = {};
    let failed = false;
    try {
      await createAll(guild, structure, interaction.user, created);
    } catch (err) {
      failed = true;
      console.error("[LOGS] Erro ao criar a estrutura automática:", err);
    }
    await setChannels(guild.id, created); // salva o que já foi criado, mesmo se algo falhou no meio
    await setStructure(guild.id, structure);
    await interaction.editReply({ components: await manualPanel(guild) });
    return warn(
      interaction,
      failed
        ? "Não consegui criar tudo. Verifique se tenho a permissão Gerenciar Canais (e criar tópicos, no caso do fórum). O que já foi criado ficou salvo."
        : structure === "forum"
          ? "Pronto. Criei a categoria **Logs** com um fórum e um tópico para cada tipo de log."
          : "Pronto. Criei a categoria **Logs** com um canal para cada tipo de log."
    );
  }

  // Estrutura preferida (aba manual)
  if (action === "logs_pref") {
    await setStructure(guild.id, interaction.values[0]);
    return interaction.update({ components: await manualPanel(guild) });
  }

  // Configuração manual: escolheu (ou limpou) o canal de um tipo de log
  if (action === "logs_manual") {
    if (!LOG_CATEGORIES[key]) return;
    if (!interaction.values.length) {
      await updateCategory(guild.id, key, { channelId: null });
      return interaction.update({ components: await manualPanel(guild, { expanded: true }) });
    }
    const channel =
      guild.channels.cache.get(interaction.values[0]) ??
      (await guild.channels.fetch(interaction.values[0]).catch(() => null));
    if (!canSend(channel, guild)) {
      return interaction.reply({
        content: "Eu não tenho permissão para ver e enviar mensagens nesse canal. Ajuste as permissões e tente de novo.",
        flags: EPHEMERAL,
      });
    }
    await updateCategory(guild.id, key, { channelId: channel.id, enabled: true });
    return interaction.update({ components: await manualPanel(guild, { expanded: true }) });
  }

  // Enviar teste: um tipo de log ou todos os configurados
  if (action === "logs_testsel") {
    const chosen = interaction.values[0];
    if (chosen !== "all" && !LOG_CATEGORIES[chosen]) return;
    await interaction.deferUpdate();

    const all = await getAllCategories(guild.id);
    const keys = chosen === "all" ? Object.keys(all) : [chosen];
    const ok = [];
    const failed = [];
    const skipped = [];
    for (const k of keys) {
      if (!all[k].channelId) {
        skipped.push(LOG_CATEGORIES[k].label);
        continue;
      }
      ((await sendTest(guild, interaction.user, k, all[k])) ? ok : failed).push(LOG_CATEGORIES[k].label);
    }

    await interaction.editReply({ components: await testPanel(guild) });
    const lines = [];
    if (ok.length) lines.push(`Teste enviado: ${ok.join(", ")}.`);
    if (failed.length) lines.push(`Não consegui enviar: ${failed.join(", ")}. Confira se o canal existe e se eu tenho permissão para ver e enviar mensagens nele.`);
    if (skipped.length && chosen !== "all") lines.push("Esse tipo de log ainda não tem canal definido.");
    if (skipped.length && chosen === "all") lines.push(`Sem canal definido: ${skipped.join(", ")}.`);
    return warn(interaction, lines.join("\n") || "Nenhum tipo de log tem canal definido ainda.");
  }

  // Escolheu a categoria no menu (ajustes por tipo)
  if (action === "logs_menu") {
    const chosen = interaction.values[0];
    if (!LOG_CATEGORIES[chosen]) return;
    return interaction.update({ components: await categoryPanel(guild, chosen) });
  }

  // Escolheu o canal de uma categoria
  if (action === "logs_channel") {
    if (!LOG_CATEGORIES[key]) return;
    const channel = guild.channels.cache.get(interaction.values[0]);
    if (!canSend(channel, guild)) {
      return interaction.reply({
        content: "Eu não tenho permissão para ver e enviar mensagens nesse canal. Ajuste as permissões e tente de novo.",
        flags: EPHEMERAL,
      });
    }
    await updateCategory(guild.id, key, { channelId: channel.id, enabled: true });
    return interaction.update({ components: await categoryPanel(guild, key) });
  }

  // Canal único para tudo
  if (action === "logs_all_channel") {
    const channel = guild.channels.cache.get(interaction.values[0]);
    if (!canSend(channel, guild)) {
      return interaction.reply({
        content: "Eu não tenho permissão para ver e enviar mensagens nesse canal. Ajuste as permissões e tente de novo.",
        flags: EPHEMERAL,
      });
    }
    await setAllChannels(guild.id, channel.id);
    return interaction.update({ components: await advancedPanel(guild) });
  }
}

module.exports = { openLogsPanel, handleLogsButton, handleLogsSelect };
