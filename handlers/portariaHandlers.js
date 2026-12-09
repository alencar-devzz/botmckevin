const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { getGuildConfig } = require("../database/getGuildConfig");
const { sendGreeting, sendWelcomeDm } = require("../utils/portaria");
const { buildPortariaPayload } = require("../utils/portariaTemplate");
const {
  buildPortariaPanel,
  buildGreetingPanel,
  buildDmPanel,
  buildBotRolesPanel,
  buildFilterPanel,
  buildVariablesPanel,
} = require("../ui/portaria");
const { buildEditorHub, buildEditorPanel, PART_ORDER } = require("../ui/portariaEditor");
const {
  MAX_IMAGES,
  buildTextModal,
  buildColorModal,
  buildImagesModalFor,
  buildThumbModal,
  buildDelayModal,
} = require("../ui/portariaModals");
const { FIELDS, GREETING_KINDS, ALL_KINDS, isUrl, resolveSettings, parseDelay } = require("../utils/portariaSettings");
const { COLOR_PRESETS, parseHexColor, parseImageUrls } = require("../utils/ticketSettings");
const { saveUploads, deleteUploads } = require("../utils/ticketMedia");

const EPHEMERAL = MessageFlags.Ephemeral;

// Abas do seletor principal da Portaria
const TABS = ["main", ...GREETING_KINDS, "dm", "bots", "filter"];

const clean = (value) => String(value ?? "").trim();

function selectValues(interaction, id) {
  try {
    return interaction.fields.getStringSelectValues(id) ?? [];
  } catch {
    return [];
  }
}

async function guard(interaction) {
  const member = interaction.member;
  const allowed =
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS);
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar a portaria.",
    flags: EPHEMERAL,
  });
  return false;
}

const warn = (interaction, content) =>
  interaction.followUp({ content, flags: EPHEMERAL }).catch(() => {});

// Painel de cada aba, sempre lido do banco na hora
async function panelFor(guild, tab) {
  const config = await getGuildConfig(guild.id);
  if (GREETING_KINDS.includes(tab)) return buildGreetingPanel(guild, config, tab);
  if (tab === "dm") return buildDmPanel(guild, config);
  if (tab === "bots") return buildBotRolesPanel(guild, config);
  if (tab === "filter") return buildFilterPanel(guild, config);
  return buildPortariaPanel(guild, config);
}

// Com "part" mostra a parte do editor da mensagem; sem ela, a tela da aba
async function screenFor(guild, kind, part) {
  if (part === "hub" && ALL_KINDS.includes(kind)) {
    return buildEditorHub(guild, await getGuildConfig(guild.id), kind);
  }
  if (part && ALL_KINDS.includes(kind) && PART_ORDER.includes(part)) {
    return buildEditorPanel(guild, await getGuildConfig(guild.id), kind, part);
  }
  return panelFor(guild, kind);
}

// O modal abre a partir do editor: o id leva a parte para a tela voltar para ela ao salvar
function withReturn(modal, part) {
  if (part && PART_ORDER.includes(part)) modal.setCustomId(`${modal.data.custom_id}:${part}`);
  return modal;
}

// Abre o painel (chamado pelo select "Comunidade")
async function openPortaria(interaction) {
  if (!(await guard(interaction))) return;
  return interaction.update({ components: await panelFor(interaction.guild, "main") });
}

// O bot precisa conseguir ver e enviar mensagens no canal escolhido
function canSend(channel, guild) {
  return channel
    ?.permissionsFor(guild.members.me)
    ?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
}

// ---------- botões ----------

async function handlePortariaButton(interaction) {
  if (!(await guard(interaction))) return;
  const [action, key, part] = interaction.customId.split(":");
  const { guild } = interaction;

  switch (action) {
    case "port_back":
      return interaction.update({ components: await panelFor(guild, "main") });

    // Engrenagem da Visão geral e botão de atualizar: abrem/recarregam a aba
    case "port_open":
    case "port_refresh":
      if (!TABS.includes(key)) return;
      return interaction.update({ components: await panelFor(guild, key) });

    // Botão "Variáveis e marcadores": a embed é atualizada com a lista; "Voltar" volta para a aba
    case "port_vars":
      if (!ALL_KINDS.includes(key)) return;
      return interaction.update({ components: buildVariablesPanel(key, part) });

    case "port_vback":
      if (!ALL_KINDS.includes(key)) return;
      return interaction.update({ components: await screenFor(guild, key, part) });

    // Botão "Editar": abre o editor já na tela inicial (seletor, linhas com ícone, setas e prévia)
    case "port_edopen":
      if (!ALL_KINDS.includes(key)) return;
      return interaction.update({ components: await screenFor(guild, key, "hub") });

    // Editor da mensagem: setas entre as partes e botão de voltar para a aba
    case "port_edgo":
      if (!ALL_KINDS.includes(key)) return;
      return interaction.update({ components: await screenFor(guild, key, part) });

    case "port_edback":
      if (!ALL_KINDS.includes(key)) return;
      return interaction.update({ components: await panelFor(guild, key) });

    // Prévia só para quem clicou: nada é enviado para o canal nem para a DM de ninguém
    case "port_prev": {
      if (!ALL_KINDS.includes(key)) return;
      await interaction.deferReply({ flags: EPHEMERAL }); // baixar as imagens do banco pode levar alguns segundos
      const config = await getGuildConfig(guild.id);
      try {
        const payload = await buildPortariaPayload(key, interaction.member, resolveSettings(key, config));
        return interaction.editReply({
          ...payload,
          // o Ephemeral já vem do deferReply; aqui só o V2 (se a mensagem usa componentes)
          flags: payload.flags ?? undefined,
          allowedMentions: { users: [interaction.user.id] },
        });
      } catch (err) {
        console.error(`[PORTARIA] Erro ao montar a prévia (${key}):`, err.message);
        return interaction.editReply({ content: "Não consegui montar a prévia agora. Tente de novo em instantes." });
      }
    }

    case "port_toggle": {
      const config = await getGuildConfig(guild.id);
      if (key === "all") config.portariaEnabled = config.portariaEnabled === false;
      else if (key === "filter") config.accountFilterEnabled = !config.accountFilterEnabled;
      else if (key === "botguard") config.botGuardEnabled = !config.botGuardEnabled;
      else if (ALL_KINDS.includes(key)) {
        const f = FIELDS[key].enabled;
        config[f] = !config[f];
      } else return;
      await config.save();
      return interaction.update({ components: await panelFor(guild, key === "botguard" ? "bots" : key) });
    }

    case "port_style": {
      if (!ALL_KINDS.includes(key)) return;
      const config = await getGuildConfig(guild.id);
      const f = FIELDS[key].style;
      config[f] = config[f] === "container" ? "text" : "container";
      await config.save();
      return interaction.update({ components: await screenFor(guild, key, part) });
    }

    case "port_msg": {
      if (!ALL_KINDS.includes(key)) return;
      const config = await getGuildConfig(guild.id);
      return interaction.showModal(withReturn(buildTextModal(key, config), part));
    }

    case "port_color": {
      if (!ALL_KINDS.includes(key)) return;
      const config = await getGuildConfig(guild.id);
      return interaction.showModal(withReturn(buildColorModal(key, config), part));
    }

    case "port_img": {
      if (!ALL_KINDS.includes(key)) return;
      const config = await getGuildConfig(guild.id);
      return interaction.showModal(withReturn(await buildImagesModalFor(key, config), part));
    }

    case "port_thumb": {
      if (!ALL_KINDS.includes(key)) return;
      const config = await getGuildConfig(guild.id);
      return interaction.showModal(withReturn(buildThumbModal(key, config), part));
    }

    // Lixeiras da parte Mídia
    case "port_imgx":
    case "port_thumbx": {
      if (!ALL_KINDS.includes(key)) return;
      const config = await getGuildConfig(guild.id);
      if (action === "port_imgx") config[FIELDS[key].images] = [];
      else config[FIELDS[key].thumb] = "none";
      await config.save();
      return interaction.update({ components: await screenFor(guild, key, part) });
    }

    case "port_delay": {
      if (!GREETING_KINDS.includes(key)) return;
      const config = await getGuildConfig(guild.id);
      return interaction.showModal(withReturn(buildDelayModal(key, config[FIELDS[key].delay]), part));
    }

    case "port_test": {
      await interaction.deferUpdate();
      const config = await getGuildConfig(guild.id);
      const member = interaction.member;

      if (key === "dm") {
        const ok = await sendWelcomeDm(member, config, { force: true });
        if (!ok) {
          await warn(
            interaction,
            "Não consegui te enviar a DM. Confira se as suas mensagens diretas estão abertas para membros deste servidor."
          );
        }
        return interaction.editReply({ components: await panelFor(guild, "dm") });
      }

      if (!GREETING_KINDS.includes(key)) return;
      const sent = await sendGreeting(key, member, config, { force: true });
      if (!sent) {
        await warn(
          interaction,
          "Não consegui enviar o teste. Confira se o canal existe e se eu tenho permissão para ver e enviar mensagens nele."
        );
      }
      return interaction.editReply({ components: await panelFor(guild, key) });
    }

    default:
      return;
  }
}

// ---------- selects ----------

async function handlePortariaSelect(interaction) {
  if (!(await guard(interaction))) return;
  const [action, key, part] = interaction.customId.split(":");
  const { guild } = interaction;

  // Select de formato da mensagem (Container ou Texto): port_fmt:<tipo>:<parte>
  if (action === "port_fmt") {
    if (!ALL_KINDS.includes(key) || !["container", "text"].includes(interaction.values[0])) return;
    const config = await getGuildConfig(guild.id);
    config[FIELDS[key].style] = interaction.values[0];
    await config.save();
    return interaction.update({ components: await screenFor(guild, key, part) });
  }

  // Cor pronta da mensagem: port_cpick:<tipo>:<parte>
  if (action === "port_cpick") {
    if (!ALL_KINDS.includes(key) || !(interaction.values[0] in COLOR_PRESETS)) return;
    const config = await getGuildConfig(guild.id);
    config[FIELDS[key].color] = COLOR_PRESETS[interaction.values[0]].value;
    await config.save();
    return interaction.update({ components: await screenFor(guild, key, part) });
  }

  // Seletor de parte do editor da mensagem
  if (action === "port_edpart") {
    if (!ALL_KINDS.includes(key) || ![...PART_ORDER, "hub"].includes(interaction.values[0])) return;
    return interaction.update({ components: await screenFor(guild, key, interaction.values[0]) });
  }

  if (action === "port_menu") {
    const tab = interaction.values[0];
    if (!TABS.includes(tab)) return;
    return interaction.update({ components: await panelFor(guild, tab) });
  }

  // Canais da mensagem (boas-vindas: até 2 · saída: 1). Limpar a seleção remove o canal.
  if (action === "port_channel") {
    if (!GREETING_KINDS.includes(key)) return;
    const channels = interaction.values.map((id) => guild.channels.cache.get(id));
    if (channels.some((channel) => !canSend(channel, guild))) {
      return interaction.reply({
        content:
          "Eu não tenho permissão para ver e enviar mensagens em um dos canais escolhidos. Ajuste as permissões e tente de novo.",
        flags: EPHEMERAL,
      });
    }
    const f = FIELDS[key];
    const config = await getGuildConfig(guild.id);
    config[f.channel] = channels[0]?.id ?? null;
    if (f.channel2) config[f.channel2] = channels[1]?.id ?? null;
    if (channels.length) config[f.enabled] = true;
    await config.save();
    return interaction.update({ components: await panelFor(guild, key) });
  }

  // Idade mínima da conta (Desligado, 1, 3, 7, 14, 30 dias...)
  if (action === "port_age") {
    const value = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    if (value === "off") {
      config.accountFilterEnabled = false;
    } else {
      const days = Number.parseInt(value, 10);
      if (Number.isNaN(days) || days < 1 || days > 365) return;
      config.accountMinAgeDays = days;
      config.accountFilterEnabled = true;
    }
    await config.save();
    return interaction.update({ components: await panelFor(guild, "filter") });
  }

  // Ação para contas bloqueadas (expulsar ou banir por 30 minutos)
  if (action === "port_action") {
    const value = interaction.values[0];
    if (!["kick", "ban30"].includes(value)) return;
    const config = await getGuildConfig(guild.id);
    config.accountFilterAction = value;
    await config.save();
    return interaction.update({ components: await panelFor(guild, "filter") });
  }

  // Canal de alertas do filtro (anti-fake) e da proteção contra bots (anti-bot). Vazio remove.
  if (action === "port_alertch") {
    const field = { filter: "accountAlertChannel", botguard: "botGuardAlertChannel" }[key];
    if (!field) return;
    const channel = guild.channels.cache.get(interaction.values[0]);
    if (channel && !canSend(channel, guild)) {
      return interaction.reply({
        content: "Eu não tenho permissão para ver e enviar mensagens nesse canal. Ajuste as permissões e tente de novo.",
        flags: EPHEMERAL,
      });
    }
    const config = await getGuildConfig(guild.id);
    config[field] = channel?.id ?? null;
    await config.save();
    return interaction.update({ components: await panelFor(guild, key === "botguard" ? "bots" : "filter") });
  }

  if (action === "port_botroles") {
    const config = await getGuildConfig(guild.id);
    config.botAutoRoles = interaction.values;
    await config.save();
    return interaction.update({ components: await panelFor(guild, "bots") });
  }
}

// ---------- modais ----------

async function handleImagesModal(interaction, kind, part) {
  const { guild } = interaction;
  const f = FIELDS[kind];

  // Baixar os arquivos pode levar alguns segundos
  await interaction.deferUpdate();

  const config = await getGuildConfig(guild.id);
  const current = [...(config[f.images] ?? [])];
  const keepIndexes = new Set(selectValues(interaction, "keep"));
  const kept = current.filter((_, index) => keepIndexes.has(String(index)));
  const removed = current.filter((_, index) => !keepIndexes.has(String(index)));

  // 1) arquivos enviados
  const uploaded = interaction.fields.getUploadedFiles("upload", false);
  const { stored, rejected } = await saveUploads({
    guildId: guild.id,
    panelId: `port-${kind}`,
    scope: "portaria",
    files: uploaded ? [...uploaded.values()] : [],
    existingSources: kept,
    room: Math.max(0, MAX_IMAGES - kept.length),
  });
  const uploadedSources = stored.map((id) => `db:${id}`);

  // 2) links digitados
  const { urls, invalid } = parseImageUrls(interaction.fields.getTextInputValue("links"));
  const fresh = urls.filter((u) => !kept.includes(u));
  const linkRoom = Math.max(0, MAX_IMAGES - kept.length - uploadedSources.length);
  const newLinks = fresh.slice(0, linkRoom);
  const ignoredLinks = invalid + Math.max(0, fresh.length - newLinks.length);

  config[f.images] = [...kept, ...uploadedSources, ...newLinks];
  await config.save();

  await deleteUploads(removed).catch((err) =>
    console.error("[PORTARIA IMAGENS] Erro ao apagar imagens removidas:", err.message)
  );

  await interaction.editReply({ components: await screenFor(guild, kind, part) });

  const notes = [...rejected];
  if (ignoredLinks) notes.push(`${ignoredLinks} link(s) ignorados (inválidos ou acima do limite).`);
  if (notes.length) await warn(interaction, notes.map((n) => `• ${n}`).join("\n").slice(0, 1900));
}

async function handlePortariaModal(interaction) {
  if (!(await guard(interaction))) return;
  const [, action, key, part] = interaction.customId.split(":");
  const { guild } = interaction;

  if (action === "img") {
    if (!ALL_KINDS.includes(key)) return;
    return handleImagesModal(interaction, key, part);
  }

  const config = await getGuildConfig(guild.id);

  if (action === "msg") {
    if (!ALL_KINDS.includes(key)) return;
    const f = FIELDS[key];
    const blank = new Set(selectValues(interaction, "blank"));

    // Preenchido = o texto; vazio + marcado = sem texto de propósito (""); vazio = usa o padrão (null)
    for (const field of ["title", "message", "footer"]) {
      const value = clean(interaction.fields.getTextInputValue(field));
      config[f[field]] = value || (blank.has(field) ? "" : null);
    }
    await config.save();
    return interaction.update({ components: await screenFor(guild, key, part) });
  }

  if (action === "color") {
    if (!ALL_KINDS.includes(key)) return;
    const hex = clean(interaction.fields.getTextInputValue("hex"));
    let color;
    if (hex) {
      color = parseHexColor(hex);
      if (color == null) {
        return interaction.reply({
          content: "Cor inválida. Use o formato #RRGGBB, por exemplo #ff00aa.",
          flags: EPHEMERAL,
        });
      }
    } else {
      color = COLOR_PRESETS[selectValues(interaction, "preset")[0]]?.value ?? null;
    }
    config[FIELDS[key].color] = color; // null = sem cor
    await config.save();
    return interaction.update({ components: await screenFor(guild, key, part) });
  }

  if (action === "thumb") {
    if (!ALL_KINDS.includes(key)) return;
    const url = clean(interaction.fields.getTextInputValue("url"));
    if (url && !isUrl(url)) {
      return interaction.reply({
        content: "Link inválido. Use um endereço começando com http:// ou https://.",
        flags: EPHEMERAL,
      });
    }
    const picked = selectValues(interaction, "thumb")[0];
    config[FIELDS[key].thumb] = url || (["avatar", "server", "none"].includes(picked) ? picked : "none");
    await config.save();
    return interaction.update({ components: await screenFor(guild, key, part) });
  }

  if (action === "delay") {
    if (!GREETING_KINDS.includes(key)) return;
    const seconds = parseDelay(interaction.fields.getTextInputValue("seconds"));
    if (seconds == null) {
      return interaction.reply({
        content: "Tempo inválido. Use algo como 30s, 2m ou 10min (até 1h), ou 0 para desligar.",
        flags: EPHEMERAL,
      });
    }
    config[FIELDS[key].delay] = seconds;
    await config.save();
    return interaction.update({ components: await screenFor(guild, key, part) });
  }

}

module.exports = {
  openPortaria,
  handlePortariaButton,
  handlePortariaSelect,
  handlePortariaModal,
};
