const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const keeper = require("../utils/callKeeper");
const {
  LIMITS,
  cleanStatuses,
  getCallPresenceConfig,
  updateCallPresenceConfig,
} = require("../utils/callPresence/store");
const engine = require("../utils/callPresence/engine");
const { buildCallPresenceHome, buildRotationModal } = require("../ui/callPresenceConfig");

const EPHEMERAL = MessageFlags.Ephemeral;

// Quem configura: Administrador ou cargos da equipe
async function guard(interaction) {
  const member = interaction.member;
  const allowed =
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS);
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar a presença em call.",
    flags: EPHEMERAL,
  });
  return false;
}

const deny = (interaction, content) => {
  const payload = { content, flags: EPHEMERAL };
  return interaction.replied || interaction.deferred ? interaction.followUp(payload) : interaction.reply(payload);
};

const warn = (interaction, content) => interaction.followUp({ content, flags: EPHEMERAL }).catch(() => {});

// ---------- painel ----------

async function homePanel(guild, cfgOverride) {
  const cfg = cfgOverride ?? (await getCallPresenceConfig(guild.id));
  const channelId = engine.resolveChannelId(guild.id, cfg);
  const channel = channelId ? guild.channels.cache.get(channelId) : null;

  return buildCallPresenceHome(guild, cfg, {
    channelId,
    channelExists: Boolean(channel),
    view: keeper.getCallView(guild.id),
    runtime: engine.getRuntime(guild.id),
    issues: channel ? engine.botIssues(guild, channel) : [],
    preview: channel ? engine.renderTemplate(guild, channel, cfg.statuses[0]) : null,
  });
}

async function openCallPresencePanel(interaction) {
  if (!(await guard(interaction))) return;
  return interaction.update({ components: await homePanel(interaction.guild) });
}

// ---------- bot na call ----------

function errorText(err, channelId) {
  switch (err?.code) {
    case "invalid_channel":
      return "Essa call não existe mais. Selecione outra call.";
    case "not_joinable":
      return (
        `Não consigo entrar em <#${channelId}>. ` +
        "Confira se eu tenho as permissões **Ver canal** e **Conectar** e se a call não está lotada."
      );
    default:
      return `Não consegui conectar em <#${channelId}>. Tente novamente em instantes.`;
  }
}

// Conecta o bot na call (o keeper salva no MongoDB e passa a mantê-la).
// Retorna true se conectou; senão avisa em efêmera e retorna false.
async function tryJoin(interaction, channelId) {
  const guild = interaction.guild;
  const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));

  try {
    await keeper.joinCall(channel);
    return true;
  } catch (err) {
    if (err?.code === "invalid_channel") {
      // Se a call apagada é a que o bot mantém, libera a seleção
      if (keeper.getSelectedChannel(guild.id) === channelId) {
        await keeper.stopCall(guild.id, "channel_deleted", { clearChannel: true }).catch(() => {});
      }
    } else if (!(err instanceof keeper.CallError)) {
      console.error("[BOTCALL] Erro ao conectar:", err);
    } else if (err.code === "connect_failed") {
      console.error("[BOTCALL] Não consegui conectar:", err.message);
    }
    await warn(interaction, errorText(err, channelId));
    return false;
  }
}

// ---------- botões ----------

async function handleCallPresenceButton(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;

  switch (interaction.customId) {
    // Liga/desliga o bot na call
    case "pcall_bot": {
      await interaction.deferUpdate();

      if (keeper.getCallView(guild.id).status !== "disconnected") {
        // Desconexão de propósito: o bot sai e NÃO volta sozinho
        await keeper.stopCall(guild.id, "button");
      } else {
        const channelId = engine.resolveChannelId(guild.id, await getCallPresenceConfig(guild.id));
        if (!channelId) await warn(interaction, "Selecione uma call primeiro.");
        else await tryJoin(interaction, channelId);
      }
      return interaction.editReply({ components: await homePanel(guild) });
    }

    // Liga/desliga a rotação de status do canal
    case "pcall_status": {
      await interaction.deferUpdate();
      const cfg = await getCallPresenceConfig(guild.id);

      if (cfg.statusEnabled) {
        const updated = await updateCallPresenceConfig(guild.id, { statusEnabled: false });
        await engine.stop(guild, { clear: true });
        return interaction.editReply({ components: await homePanel(guild, updated) });
      }

      if (!engine.resolveChannelId(guild.id, cfg)) {
        await warn(interaction, "Selecione uma call primeiro.");
        return interaction.editReply({ components: await homePanel(guild) });
      }

      const updated = await updateCallPresenceConfig(guild.id, { statusEnabled: true });
      const result = await engine.restart(guild, { reset: true });
      await interaction.editReply({ components: await homePanel(guild, updated) });
      if (!result.ok && result.error) {
        await warn(interaction, `Ativei a rotação, mas não consegui trocar o status agora: ${result.error}.`);
      }
      return;
    }

    // Troca para o próximo status agora
    case "pcall_now": {
      await interaction.deferUpdate();
      const result = await engine.nextNow(guild);
      await interaction.editReply({ components: await homePanel(guild) });
      if (!result.ok && result.error && result.error !== "desligado") {
        await warn(interaction, `Não consegui trocar o status: ${result.error}.`);
      }
      return;
    }

    // Abre o modal de edição
    case "pcall_edit":
      return interaction.showModal(buildRotationModal(await getCallPresenceConfig(guild.id)));

    default:
      return;
  }
}

// ---------- select (call principal) ----------

async function handleCallPresenceSelect(interaction) {
  if (!(await guard(interaction))) return;
  const { guild, customId, values } = interaction;
  if (customId !== "pcall_channel") return;

  const channel = guild.channels.cache.get(values[0]);
  if (!channel?.isVoiceBased()) return deny(interaction, "Escolha um canal de voz.");

  await interaction.deferUpdate();

  // Com o bot conectado, ele vai para a nova call. Se não conseguir, a call principal continua a antiga.
  const view = keeper.getCallView(guild.id);
  if (view.status !== "disconnected" && view.channelId !== channel.id) {
    if (!(await tryJoin(interaction, channel.id))) {
      return interaction.editReply({ components: await homePanel(guild) });
    }
  }

  const updated = await updateCallPresenceConfig(guild.id, { channelId: channel.id });
  await engine.moveChannel(guild, channel.id); // limpa o status da call antiga e começa na nova
  return interaction.editReply({ components: await homePanel(guild, updated) });
}

// ---------- modal (textos e tempo) ----------

// "90" -> 90s (sem unidade, são segundos) · "90s" · "5m" · "1h" · também "5 min", "2 horas"
function parseInterval(raw) {
  const match = String(raw)
    .trim()
    .toLowerCase()
    .match(/^(\d+)\s*(s|seg|segs|segundos?|m|min|mins|minutos?|h|hs|horas?)?$/);
  if (!match) return null;

  const amount = Number(match[1]);
  const unit = match[2] ?? "s";
  if (unit.startsWith("h")) return amount * 3600;
  if (unit.startsWith("m")) return amount * 60;
  return amount;
}

async function handleCallPresenceModal(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;

  // Textos: um por linha, sem linhas vazias
  const rawLines = interaction.fields
    .getTextInputValue("statuses")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!rawLines.length) return deny(interaction, "Informe pelo menos um status.");
  if (rawLines.length > LIMITS.maxStatuses) {
    return deny(interaction, `Use no máximo ${LIMITS.maxStatuses} textos (você enviou ${rawLines.length}).`);
  }
  const tooLong = rawLines.findIndex((line) => line.length > LIMITS.maxStatusLength);
  if (tooLong !== -1) {
    return deny(interaction, `O texto da linha ${tooLong + 1} passa de ${LIMITS.maxStatusLength} caracteres.`);
  }

  // Tempo
  const seconds = parseInterval(interaction.fields.getTextInputValue("interval"));
  if (seconds === null) return deny(interaction, "Trocar a cada: use algo como 90s, 5m ou 1h.");
  if (seconds < LIMITS.minInterval || seconds > LIMITS.maxInterval) {
    return deny(interaction, "Trocar a cada: use um valor entre 1 minuto (60s) e 1 hora (3600s).");
  }

  if (interaction.isFromMessage()) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: EPHEMERAL });

  const updated = await updateCallPresenceConfig(guild.id, {
    statuses: cleanStatuses(rawLines),
    intervalSec: seconds,
  });

  // Rotação ligada: recomeça pelo primeiro texto já com os novos textos e o novo tempo
  if (updated.statusEnabled) await engine.restart(guild, { reset: true });

  return interaction.editReply({ components: await homePanel(guild, updated), flags: MessageFlags.IsComponentsV2 });
}

module.exports = {
  openCallPresencePanel,
  handleCallPresenceButton,
  handleCallPresenceSelect,
  handleCallPresenceModal,
};
