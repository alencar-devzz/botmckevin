const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { getAusentesConfig, updateAusentesConfig, resetAusentesConfig } = require("../utils/ausentes/store");
const { syncGuild, releaseAll, botIssues, countInside } = require("../utils/ausentes/engine");
const { getCategory, isLogsEnabled } = require("../utils/logs/store");
const {
  buildAusentesHome,
  buildAusentesRoles,
  buildAusentesTools,
  buildTimeModal,
} = require("../ui/ausentesConfig");

const V2 = MessageFlags.IsComponentsV2;
const EPHEMERAL = MessageFlags.Ephemeral;

// Quem configura: Administrador ou cargos da equipe
async function guard(interaction) {
  const member = interaction.member;
  const allowed =
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS);
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar o canal de ausentes.",
    flags: EPHEMERAL,
  });
  return false;
}

const deny = (interaction, content) => {
  const payload = { content, flags: EPHEMERAL };
  return interaction.replied || interaction.deferred ? interaction.followUp(payload) : interaction.reply(payload);
};

const warn = (interaction, content) => interaction.followUp({ content, flags: EPHEMERAL }).catch(() => {});

// Reaplica a configuração em quem está na call, sem segurar a resposta do painel
const resync = (guild) => syncGuild(guild).catch((err) => console.error("[AUSENTES] Erro ao sincronizar:", err.message));

async function homePanel(guild, cfgOverride, tab) {
  const cfg = cfgOverride ?? (await getAusentesConfig(guild.id));
  const [logCfg, master] = await Promise.all([getCategory(guild.id, "ausentes"), isLogsEnabled(guild.id)]);
  const channel = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;

  return buildAusentesHome(
    guild,
    cfg,
    {
      inside: countInside(guild, cfg),
      issues: channel ? botIssues(guild, channel, cfg) : [],
      log: { channelId: logCfg.channelId, enabled: logCfg.enabled, master },
    },
    tab
  );
}

async function toolsPanel(guild) {
  const cfg = await getAusentesConfig(guild.id);
  return buildAusentesTools(guild, cfg, { inside: countInside(guild, cfg) });
}

async function openAusentesPanel(interaction) {
  if (!(await guard(interaction))) return;
  return interaction.update({ components: await homePanel(interaction.guild) });
}

// Botões que apenas alternam um campo
const TOGGLES = {
  ausentes_toggle: "enabled",
  ausentes_mic: "blockMic",
  ausentes_audio: "blockAudio",
  ausentes_logjoin: "logJoin",
  ausentes_logleave: "logLeave",
  ausentes_admins: "exemptAdmins",
};

// Estas mudanças alteram quem está bloqueado agora
const NEEDS_SYNC = new Set(["enabled", "blockMic", "blockAudio", "exemptAdmins"]);

// Em qual aba (ui/ausentesConfig.js > tabsGroup) cada botão aparece, pra reabrir na mesma depois de clicar
const TAB_OF = {
  ausentes_mic: "bloqueio",
  ausentes_audio: "bloqueio",
  ausentes_logjoin: "logs",
  ausentes_logleave: "logs",
  ausentes_admins: "isencoes",
};

// Permissões que o bloqueio de fala do canal mexe (@everyone)
const SPEAK_PERMS = ["Speak", "Stream", "UseSoundboard", "UseExternalSounds", "UseEmbeddedActivities"];

function speakOverwrite(value) {
  const patch = {};
  for (const name of SPEAK_PERMS) {
    if (PermissionFlagsBits[name] !== undefined) patch[name] = value;
  }
  return patch;
}

async function handleAusentesButton(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;
  const [action, arg] = interaction.customId.split(":");

  if (TOGGLES[action]) {
    const field = TOGGLES[action];
    const cfg = await getAusentesConfig(guild.id);
    const updated = await updateAusentesConfig(guild.id, { [field]: !cfg[field] });
    await interaction.update({ components: await homePanel(guild, updated, TAB_OF[action]) });
    if (NEEDS_SYNC.has(field)) resync(guild);
    return;
  }

  switch (action) {
    case "ausentes_home":
      return interaction.update({ components: await homePanel(guild) });

    case "ausentes_page": {
      if (arg === "roles") {
        return interaction.update({ components: buildAusentesRoles(guild, await getAusentesConfig(guild.id)) });
      }
      return interaction.update({ components: await toolsPanel(guild) });
    }

    case "ausentes_edit":
      return interaction.showModal(buildTimeModal(await getAusentesConfig(guild.id)));

    case "ausentes_clear": {
      const updated = await updateAusentesConfig(guild.id, { channelId: null });
      await interaction.update({ components: await homePanel(guild, updated) });
      resync(guild); // libera quem estava no canal
      return;
    }

    case "ausentes_reset": {
      await interaction.deferUpdate();
      const updated = await resetAusentesConfig(guild.id);
      await syncGuild(guild).catch(() => {});
      return interaction.editReply({ components: await homePanel(guild, updated) });
    }

    case "ausentes_resync": {
      await interaction.deferUpdate();
      await syncGuild(guild).catch((err) => console.error("[AUSENTES] Erro ao sincronizar:", err.message));
      return interaction.editReply({ components: await toolsPanel(guild) });
    }

    case "ausentes_release": {
      await interaction.deferUpdate();
      const { released, pending } = await releaseAll(guild);
      await interaction.editReply({ components: await toolsPanel(guild) });
      return warn(
        interaction,
        `Liberei ${released} ${released === 1 ? "pessoa" : "pessoas"}.` +
          (pending
            ? ` ${pending} ${pending === 1 ? "pessoa saiu" : "pessoas saíram"} das calls: ${pending === 1 ? "será liberada" : "serão liberadas"} ao entrar em outra call.`
            : "")
      );
    }

    case "ausentes_nativeset": {
      const cfg = await getAusentesConfig(guild.id);
      if (!cfg.channelId) return deny(interaction, "Defina o canal de ausentes primeiro.");
      await interaction.deferUpdate();
      try {
        await guild.setAFKChannel(cfg.channelId, `AFK nativo definido por ${interaction.user.tag}`);
      } catch (err) {
        console.error("[AUSENTES] Erro ao definir o AFK nativo:", err.message);
        await warn(interaction, "Não consegui definir o AFK nativo. Verifique se tenho a permissão Gerenciar Servidor.");
      }
      return interaction.editReply({ components: await toolsPanel(guild) });
    }

    case "ausentes_nativeclear": {
      await interaction.deferUpdate();
      try {
        await guild.setAFKChannel(null, `AFK nativo removido por ${interaction.user.tag}`);
      } catch (err) {
        console.error("[AUSENTES] Erro ao remover o AFK nativo:", err.message);
        await warn(interaction, "Não consegui remover o AFK nativo. Verifique se tenho a permissão Gerenciar Servidor.");
      }
      return interaction.editReply({ components: await toolsPanel(guild) });
    }

    case "ausentes_permapply":
    case "ausentes_permclear": {
      const cfg = await getAusentesConfig(guild.id);
      const channel = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;
      if (!channel) return deny(interaction, "Defina o canal de ausentes primeiro.");
      await interaction.deferUpdate();

      const apply = action === "ausentes_permapply";
      try {
        await channel.permissionOverwrites.edit(
          guild.roles.everyone,
          speakOverwrite(apply ? false : null),
          { reason: `Canal de ausentes: ${apply ? "bloqueio de fala" : "bloqueio removido"} por ${interaction.user.tag}` }
        );
      } catch (err) {
        console.error("[AUSENTES] Erro ao editar as permissões do canal:", err.message);
        await warn(interaction, "Não consegui editar as permissões do canal. Verifique se tenho Gerenciar Canais e Gerenciar Cargos.");
      }
      return interaction.editReply({ components: await toolsPanel(guild) });
    }

    default:
      return;
  }
}

async function handleAusentesSelect(interaction) {
  if (!(await guard(interaction))) return;
  const { guild, customId, values } = interaction;

  // Troca de aba (Bloqueio ao entrar / Logs / Isenções / Mais configurações)
  if (customId === "ausentes_tab") {
    return interaction.update({ components: await homePanel(guild, undefined, values[0]) });
  }

  // Canal de voz de ausentes
  if (customId === "ausentes_channel") {
    const channel = guild.channels.cache.get(values[0]);
    if (!channel?.isVoiceBased()) return deny(interaction, "Escolha um canal de voz.");

    const updated = await updateAusentesConfig(guild.id, { channelId: channel.id });
    await interaction.update({ components: await homePanel(guild, updated) });
    resync(guild); // bloqueia quem já está no canal e libera quem estava no antigo
    return;
  }

  // Cargos isentos (a lista pode ficar vazia)
  if (customId === "ausentes_roles") {
    const list = values.filter((id) => id !== guild.id); // nunca o @everyone
    const updated = await updateAusentesConfig(guild.id, { exemptRoles: list });
    await interaction.update({ components: buildAusentesRoles(guild, updated) });
    resync(guild);
    return;
  }

  // Tempo do AFK nativo do Discord
  if (customId === "ausentes_nativetimeout") {
    await interaction.deferUpdate();
    try {
      await guild.setAFKTimeout(Number(values[0]), `Tempo do AFK nativo alterado por ${interaction.user.tag}`);
    } catch (err) {
      console.error("[AUSENTES] Erro ao mudar o tempo do AFK nativo:", err.message);
      await warn(interaction, "Não consegui alterar o tempo. Verifique se tenho a permissão Gerenciar Servidor.");
    }
    return interaction.editReply({ components: await toolsPanel(guild) });
  }
}

async function handleAusentesModal(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;

  const raw = interaction.fields.getTextInputValue("minutes").trim();
  let minutes = 0;
  if (raw) {
    if (!/^\d+$/.test(raw)) return deny(interaction, "Desconectar após: use apenas números inteiros.");
    minutes = Number(raw);
    if (minutes > 1440) return deny(interaction, "Desconectar após: use um valor entre 0 e 1440.");
  }

  const updated = await updateAusentesConfig(guild.id, { disconnectAfter: minutes });
  const components = await homePanel(guild, updated);
  if (interaction.isFromMessage()) await interaction.update({ components });
  else await interaction.reply({ components, flags: V2 | EPHEMERAL });
  resync(guild); // reagenda o tempo de quem já está no canal
}

module.exports = { openAusentesPanel, handleAusentesButton, handleAusentesSelect, handleAusentesModal };
