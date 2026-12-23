const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const {
  getBumpConfig,
  updateBumpConfig,
  resetBumpMessage,
  resetBumpConfig,
  getBumpState,
} = require("../utils/bump/store");
const { buildBumpMessage, parseColor, isUrl } = require("../utils/bump/render");
const { sendReminder } = require("../utils/bump/engine");
const { DISBOARD_ID } = require("../utils/bump/defaults");
const { COLORS } = require("../utils/msgBuilder/store");
const {
  buildBumpHome,
  buildBumpResetConfirm,
  buildBumpChannels,
  buildBumpMessagePage,
  buildBumpMessageReset,
  buildHexModal,
  getBumpPart,
  setBumpPart,
  buildTimingModal,
  buildTextModal,
  buildEmbedModal,
  buildContainerStyleModal,
  buildMediaModal,
} = require("../ui/bumpConfig");
const { canConfigureSystem } = require("../utils/access");

const V2 = MessageFlags.IsComponentsV2;
const EPHEMERAL = MessageFlags.Ephemeral;

const KINDS = ["reminder", "thanks"];
const MODE_NEXT = { container: "embed", embed: "text", text: "container" };
const TOGGLES = ["enabled", "remind", "thank", "mentionLastBumper", "thanksMention", "deleteOldReminder"];

// Quem configura: Administrador ou cargos da equipe
async function guard(interaction) {
  const member = interaction.member;
  const allowed = await canConfigureSystem(member, "bump");
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar o Bump reminder.",
    flags: EPHEMERAL,
  });
  return false;
}

const deny = (interaction, content) => {
  const payload = { content, flags: EPHEMERAL };
  return interaction.replied || interaction.deferred ? interaction.followUp(payload) : interaction.reply(payload);
};

const homePanel = async (guild, tab, open) =>
  buildBumpHome(guild, await getBumpConfig(guild.id), await getBumpState(guild.id), tab, open);

// Em qual aba (ui/bumpConfig.js > tabsGroup) cada toggle aparece, pra reabrir na mesma depois de clicar
// ("enabled" fica em Ajustes rápidos, fora das abas)
const TAB_OF = {
  remind: "mensagens",
  thank: "mensagens",
  mentionLastBumper: "mensagens",
  thanksMention: "mensagens",
  deleteOldReminder: "mensagens",
};

async function openBumpPanel(interaction) {
  if (!(await guard(interaction))) return;
  return interaction.update({ components: await homePanel(interaction.guild) });
}

// Mostra o painel atualizado (o modal pode ter vindo de uma mensagem ou não)
async function showPanel(interaction, components) {
  if (interaction.isFromMessage()) return interaction.update({ components });
  return interaction.reply({ components, flags: V2 | EPHEMERAL });
}

// Pré-visualização só para quem clicou (ninguém é marcado de verdade)
async function preview(interaction, kinds) {
  const { guild } = interaction;
  const cfg = await getBumpConfig(guild.id);
  const state = await getBumpState(guild.id);
  const now = new Date();
  const nextAt = new Date(now.getTime() + cfg.intervalMinutes * 60_000);
  const user = { id: interaction.user.id, name: interaction.member?.displayName ?? interaction.user.username };

  const payloads = kinds.map((kind) => {
    const payload = buildBumpMessage(kind, cfg, {
      guild,
      channelId: cfg.channelId,
      now,
      nextAt: kind === "thanks" ? nextAt : now,
      lastBumpAt: state?.lastBumpAt ?? now,
      total: state?.totalBumps ?? 0,
      user,
      pingUser: kind === "reminder" ? cfg.mentionLastBumper : cfg.thanksMention,
      pingRoles: kind === "reminder",
    });
    return { ...payload, allowedMentions: { parse: [] }, flags: (payload.flags ?? 0) | EPHEMERAL };
  });

  await interaction.reply(payloads[0]);
  for (const payload of payloads.slice(1)) {
    await interaction.followUp(payload);
  }
}

const SEND_ERRORS = {
  no_channel: "Defina o canal do lembrete em \"Canal e cargos\" (ou dê um bump antes, para o bot descobrir o canal).",
  no_access: "Não consigo enviar mensagens no canal do lembrete. Dê ao bot as permissões Ver Canal e Enviar Mensagens.",
  guild: "Não encontrei o servidor.",
  disabled: "O lembrete está desativado.",
};

async function handleBumpButton(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;
  const [action, arg, arg2] = interaction.customId.split(":");

  switch (action) {
    case "bumpcfg_home":
      return interaction.update({ components: await homePanel(guild, arg) });

    case "bumpcfg_toggle": {
      if (!TOGGLES.includes(arg)) return;
      const cfg = await getBumpConfig(guild.id);
      await updateBumpConfig(guild.id, { [arg]: !cfg[arg] });
      return interaction.update({ components: await homePanel(guild, TAB_OF[arg], interaction.customId) });
    }

    case "bumpcfg_page": {
      const cfg = await getBumpConfig(guild.id);
      if (arg === "channels") return interaction.update({ components: buildBumpChannels(guild, cfg) });
      if (KINDS.includes(arg)) return interaction.update({ components: buildBumpMessagePage(cfg, arg, setBumpPart(guild.id, arg, "home")) });
      return;
    }

    // setas do editor de mensagem: bumpcfg_go:<tipo>:<parte>
    case "bumpcfg_go": {
      if (!KINDS.includes(arg)) return;
      const part = setBumpPart(guild.id, arg, arg2);
      return interaction.update({ components: buildBumpMessagePage(await getBumpConfig(guild.id), arg, part) });
    }

    case "bumpcfg_timing":
      return interaction.showModal(buildTimingModal(await getBumpConfig(guild.id)));

    case "bumpcfg_preview":
      return preview(interaction, KINDS.includes(arg) ? [arg] : KINDS);

    case "bumpcfg_send": {
      await interaction.deferReply({ flags: EPHEMERAL });
      const result = await sendReminder(interaction.client, guild.id, { force: true }).catch((err) => {
        console.error("[BUMP] Erro ao enviar o lembrete manual:", err.message);
        return { ok: false, reason: "error" };
      });
      return interaction.editReply(
        result.ok
          ? `Lembrete enviado em <#${result.channelId}>.`
          : SEND_ERRORS[result.reason] ?? "Não consegui enviar o lembrete agora."
      );
    }

    case "bumpcfg_reset":
      return interaction.update({ components: buildBumpResetConfirm() });

    case "bumpcfg_reset_yes":
      await resetBumpConfig(guild.id);
      return interaction.update({ components: await homePanel(guild) });
  }

  // Ações das telas de mensagem: o argumento é o tipo (reminder / thanks)
  if (!KINDS.includes(arg)) return;
  const cfg = await getBumpConfig(guild.id);
  const page = async () => buildBumpMessagePage(await getBumpConfig(guild.id), arg, getBumpPart(guild.id, arg));

  switch (action) {
    case "bumpcfg_mode":
      await updateBumpConfig(guild.id, { [`${arg}.mode`]: MODE_NEXT[cfg[arg].mode] });
      return interaction.update({ components: await page() });

    case "bumpcfg_ts":
      await updateBumpConfig(guild.id, { [`${arg}.embedTimestamp`]: !cfg[arg].embedTimestamp });
      return interaction.update({ components: await page() });

    case "bumpcfg_thumb":
      await updateBumpConfig(guild.id, { [`${arg}.thumbnailServer`]: !cfg[arg].thumbnailServer });
      return interaction.update({ components: await page() });

    // Lixeira do Editor: pede confirmação antes de restaurar o padrão
    case "bumpcfg_resetmsg":
      return interaction.update({ components: buildBumpMessageReset(arg) });

    case "bumpcfg_resetmsg_ok":
      await resetBumpMessage(guild.id, arg);
      setBumpPart(guild.id, arg, "home");
      return interaction.update({ components: await page() });

    // Lixeiras da parte Mídia: limpam só o link da imagem principal ou da miniatura
    case "bumpcfg_imgx":
    case "bumpcfg_thumbx": {
      const isImg = action === "bumpcfg_imgx";
      const key = cfg[arg].mode === "container" ? (isImg ? "containerImage" : "containerThumbnail") : isImg ? "embedImage" : "embedThumbnail";
      await updateBumpConfig(guild.id, { [`${arg}.${key}`]: "" });
      return interaction.update({ components: await page() });
    }

    // Cor sob medida (hexadecimal)
    case "bumpcfg_hex":
      return interaction.showModal(buildHexModal(cfg, arg));

    case "bumpcfg_text":
      return interaction.showModal(buildTextModal(cfg, arg));

    case "bumpcfg_embed":
      return interaction.showModal(
        cfg[arg].mode === "container" ? buildContainerStyleModal(cfg, arg) : buildEmbedModal(cfg, arg)
      );

    case "bumpcfg_media":
      return interaction.showModal(buildMediaModal(cfg, arg));
  }
}

async function handleBumpSelect(interaction) {
  if (!(await guard(interaction))) return;
  const { guild, customId, values } = interaction;

  // Troca de aba (Lembrete/agradecimento/marcações / Mais configurações)
  if (customId === "bumpcfg_tab") {
    // "open:<tipo>" abre direto o editor da mensagem
    if (values[0].startsWith("open:") && KINDS.includes(values[0].slice(5))) {
      const kind = values[0].slice(5);
      return interaction.update({ components: buildBumpMessagePage(await getBumpConfig(guild.id), kind, setBumpPart(guild.id, kind, "home")) });
    }
    return interaction.update({ components: await homePanel(guild, values[0]) });
  }

  // seletor principal do editor de mensagem: bumpcfg_part:<tipo>
  if (customId.startsWith("bumpcfg_part:")) {
    const kind = customId.split(":")[1];
    if (!KINDS.includes(kind)) return;
    const part = setBumpPart(guild.id, kind, values[0]);
    return interaction.update({ components: buildBumpMessagePage(await getBumpConfig(guild.id), kind, part) });
  }

  // cor pronta da mensagem: bumpcfg_color:<tipo> (valor "none" ou a chave da cor)
  if (customId.startsWith("bumpcfg_color:")) {
    const kind = customId.split(":")[1];
    if (!KINDS.includes(kind)) return;
    const cfg = await getBumpConfig(guild.id);
    const preset = COLORS[values[0]];
    const hex = preset ? `#${preset.value.toString(16).padStart(6, "0").toUpperCase()}` : "";
    const key = cfg[kind].mode === "container" ? "containerColor" : "embedColor";
    await updateBumpConfig(guild.id, { [`${kind}.${key}`]: hex || (key === "embedColor" ? "#5865F2" : "") });
    return interaction.update({ components: buildBumpMessagePage(await getBumpConfig(guild.id), kind, getBumpPart(guild.id, kind)) });
  }

  // select de formato da mensagem: bumpcfg_format:<tipo>
  if (customId.startsWith("bumpcfg_format:")) {
    const kind = customId.split(":")[1];
    if (!KINDS.includes(kind) || !["container", "embed", "text"].includes(values[0])) return;
    await updateBumpConfig(guild.id, { [`${kind}.mode`]: values[0] });
    return interaction.update({ components: buildBumpMessagePage(await getBumpConfig(guild.id), kind, getBumpPart(guild.id, kind)) });
  }

  if (customId === "bumpcfg_channel") {
    const cfg = await updateBumpConfig(guild.id, { channelId: values[0] ?? "" });
    return interaction.update({ components: buildBumpChannels(guild, cfg, "channel") });
  }

  if (customId === "bumpcfg_roles") {
    const list = values.filter((id) => id !== guild.id); // nunca o @everyone
    const cfg = await updateBumpConfig(guild.id, { mentionRoles: list });
    return interaction.update({ components: buildBumpChannels(guild, cfg, "roles") });
  }
}

const field = (interaction, id) => {
  try {
    return interaction.fields.getTextInputValue(id).trim();
  } catch {
    return null; // campo não veio no modal
  }
};

function readNumber(interaction, id, current, min, max, label) {
  const raw = field(interaction, id);
  if (!raw) return { value: current };
  if (!/^\d+$/.test(raw)) return { error: `${label}: use apenas números inteiros.` };
  const n = Number(raw);
  if (n < min || n > max) return { error: `${label}: use um valor entre ${min} e ${max}.` };
  return { value: n };
}

// Campos de link: vazio limpa, texto que não é link https:// cancela com aviso
function readUrls(interaction, map) {
  const patch = {};
  for (const [id, [key, label]] of Object.entries(map)) {
    const raw = field(interaction, id);
    if (raw === null) continue;
    if (raw && !isUrl(raw)) return { error: `${label}: use um link começando com http:// ou https://.` };
    patch[key] = raw;
  }
  return { patch };
}

async function handleBumpModal(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;
  const [, name, kind] = interaction.customId.split(":");
  const cfg = await getBumpConfig(guild.id);

  if (name === "timing") {
    const interval = readNumber(interaction, "interval", cfg.intervalMinutes, 1, 10080, "Tempo entre bumps");
    if (interval.error) return deny(interaction, interval.error);
    const repeat = readNumber(interaction, "repeat", cfg.repeatMinutes, 0, 1440, "Repetir lembrete");
    if (repeat.error) return deny(interaction, repeat.error);

    const botId = field(interaction, "botId") || DISBOARD_ID;
    if (!/^\d{15,25}$/.test(botId)) return deny(interaction, "ID do bot: cole o ID numérico do bot de bump.");

    const command = (field(interaction, "command") || "bump").replace(/^\/+/, "").toLowerCase();
    const keywords = (field(interaction, "keywords") ?? "")
      .split(/[,\n]/)
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 20);

    await updateBumpConfig(guild.id, {
      intervalMinutes: interval.value,
      repeatMinutes: repeat.value,
      bumpBotId: botId,
      commandName: command,
      successKeywords: keywords,
    });
    return showPanel(interaction, await homePanel(guild));
  }

  if (!KINDS.includes(kind)) return;

  if (name === "hex") {
    const color = field(interaction, "color");
    if (color && parseColor(color) === null) return deny(interaction, "Cor: use um código hex, por exemplo #FF8800.");
    const key = cfg[kind].mode === "container" ? "containerColor" : "embedColor";
    await updateBumpConfig(guild.id, { [`${kind}.${key}`]: color ? `#${color.replace("#", "").toUpperCase()}` : key === "embedColor" ? "#5865F2" : "" });
  } else if (name === "text") {
    const value = field(interaction, "text") ?? "";
    await updateBumpConfig(guild.id, { [`${kind}.text`]: value });
  } else if (name === "ctext") {
    await updateBumpConfig(guild.id, { [`${kind}.containerText`]: field(interaction, "text") ?? "" });
  } else if (name === "cstyle") {
    const color = field(interaction, "color");
    if (color && parseColor(color) === null) {
      return deny(interaction, "Cor: use um código hex, por exemplo #5865F2.");
    }
    const { patch, error } = readUrls(interaction, {
      thumbnail: ["containerThumbnail", "Miniatura"],
      image: ["containerImage", "Imagem grande"],
    });
    if (error) return deny(interaction, error);
    await updateBumpConfig(guild.id, {
      [`${kind}.containerColor`]: color ? `#${color.replace("#", "").toUpperCase()}` : "",
      ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [`${kind}.${k}`, v])),
    });
  } else if (name === "embed") {
    const color = field(interaction, "color");
    if (color && parseColor(color) === null) {
      return deny(interaction, "Cor: use um código hex, por exemplo #5865F2.");
    }
    await updateBumpConfig(guild.id, {
      [`${kind}.embedTitle`]: field(interaction, "title") ?? "",
      [`${kind}.embedDescription`]: field(interaction, "description") ?? "",
      [`${kind}.embedColor`]: color ? `#${color.replace("#", "").toUpperCase()}` : "#5865F2",
      [`${kind}.embedAuthor`]: field(interaction, "author") ?? "",
      [`${kind}.embedFooter`]: field(interaction, "footer") ?? "",
    });
  } else if (name === "media") {
    const { patch, error } = readUrls(interaction, {
      image: ["embedImage", "Imagem grande"],
      thumbnail: ["embedThumbnail", "Miniatura"],
      url: ["embedUrl", "Link do título"],
      authorIcon: ["embedAuthorIcon", "Ícone do autor"],
      footerIcon: ["embedFooterIcon", "Ícone do rodapé"],
    });
    if (error) return deny(interaction, error);
    await updateBumpConfig(
      guild.id,
      Object.fromEntries(Object.entries(patch).map(([k, v]) => [`${kind}.${k}`, v]))
    );
  } else {
    return;
  }

  return showPanel(interaction, buildBumpMessagePage(await getBumpConfig(guild.id), kind, getBumpPart(guild.id, kind)));
}

module.exports = { openBumpPanel, handleBumpButton, handleBumpSelect, handleBumpModal };
