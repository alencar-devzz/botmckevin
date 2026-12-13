const { minutes, validZone } = require("../utils/ticketHours");
const {
  MessageFlags,
  PermissionFlagsBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
} = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const GuildConfig = require("../database/models/GuildConfig");
const {
  MAX_OPTIONS,
  MAX_IMAGES,
  MAX_PANELS,
  COLOR_PRESETS,
  ARCHIVE_OPTIONS,
  defaultOptions,
  parseHexColor,
  parseImageUrls,
  makeOptionKey,
  parseOptionEmoji,
  DEFAULTS,
  PANEL_FORMATS,
} = require("../utils/ticketSettings");
const { parseEmojiInput } = require("../utils/post/emojis");
const {
  listPanels,
  getPanel,
  createPanel,
  updatePanel,
  deletePanelDoc,
} = require("../utils/ticketPanelStore");
const { sendTicketPanel, refreshTicketPanels, deleteSentPanels } = require("../utils/ticketPanels");
const {
  describeSources,
  saveUploads,
  deleteUploads,
  cloneUploads,
  loadTicketMedia,
} = require("../utils/ticketMedia");
const { countOpen } = require("../utils/ticketRecords");
const {
  buildTicketPanelMessage,
  buildTicketContainer,
  buildClaimedMessage,
  buildTicketCreatedEphemeral,
  buildLimitReached,
  buildOffHours,
  buildCloseConfirm,
} = require("../ui/ticket");
const {
  buildTicketHome,
  buildPanelManager,
  buildSection,
  buildOptionDetail,
  buildDeleteConfirm,
} = require("../ui/ticketConfig");
const {
  buildNewPanelModal,
  buildRenameModal,
  buildAppearanceTextModal,
  buildColorModal,
  buildImagesModal,
  buildThumbModal,
  buildButtonModal,
  buildPlaceholderModal,
  buildInternalTextModal,
  buildClaimedTextModal,
  buildSuccessTextModal,
  buildSuccessButtonModal,
  buildTicketActionModal,
  buildFieldColorModal,
  buildCloseConfirmTextModal,
  buildLimitTextModal,
  buildOptionTitleModal,
  buildLimitModal,
  buildOptionModal,
  buildOptionEmojiModal,
  buildStaffGroupModal,
} = require("../ui/ticketConfigModals");
const {
  FIELDS: STAFF_FIELDS,
  GROUPS: STAFF_GROUPS,
  TOGGLES: STAFF_TOGGLES,
  OPTION_TOGGLES,
  MENTION_FORMATS,
} = require("../utils/ticketStaff");

const EPHEMERAL = MessageFlags.Ephemeral;

// Só administradores e a equipe podem mexer na configuração dos tickets
async function guard(interaction) {
  const member = interaction.member;
  const allowed =
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS);
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar o sistema de tickets.",
    flags: EPHEMERAL,
  });
  return false;
}

const warn = (interaction, content) =>
  interaction.followUp({ content, flags: EPHEMERAL }).catch(() => {});

const parse = (customId) => {
  const [action, id, extra] = customId.split(":");
  return { action, id, extra };
};

// ---------- caminho percorrido (botão Voltar) ----------
// Guarda, por pessoa e por painel, as telas por onde ela passou. O Voltar dos editores de mensagem
// (tcfg_back) volta para a tela em que ela estava; sem histórico (ex.: o bot reiniciou), usa a tela padrão.
const NAV_LIMIT = 24;
const NAV_TTL = 6 * 60 * 60 * 1000;
const navState = new Map(); // "usuário:painel" -> { current, stack, at }

function trackView(interaction, panelId, view, { reset = false, back = false } = {}) {
  const key = `${interaction.user.id}:${panelId}`;
  const now = Date.now();
  if (navState.size > 500) for (const [k, v] of navState) if (now - v.at > NAV_TTL) navState.delete(k);

  let state = navState.get(key);
  if (!state || reset || now - state.at > NAV_TTL) state = { current: null, stack: [], at: now };

  if (!back && state.current && state.current !== view) {
    const seen = state.stack.lastIndexOf(view);
    if (seen >= 0) state.stack.length = seen; // voltou para uma tela já visitada: não acumula ciclo
    else state.stack.push(state.current);
    if (state.stack.length > NAV_LIMIT) state.stack.shift();
  }
  state.current = view;
  state.at = now;
  navState.set(key, state);
}

function popView(interaction, panelId, fallback) {
  const state = navState.get(`${interaction.user.id}:${panelId}`);
  const target = state?.stack.pop() ?? fallback;
  trackView(interaction, panelId, target, { back: true });
  return target;
}

// Monta a tela pedida e registra no caminho
function viewSection(interaction, name, panel, guild) {
  trackView(interaction, panel.id, name);
  return buildSection(name, panel, guild);
}

const clean = (value) => {
  const v = value?.trim();
  return v ? v : null;
};

// Campos de cor que usam o modal genérico tcfg_color / tcfg_modal_color
const COLOR_FIELDS = new Set([
  "internalColor",
  "claimedColor",
  "successColor",
  "closeConfirmColor",
  "limitColor",
  "offColor",
  "staffMenuColor",
  "staffMentionColor",
  "staffResultColor",
]);
const COLOR_FIELD_SECTION = {
  internalColor: "interno",
  claimedColor: "reivindicacao",
  successColor: "ed_success",
  closeConfirmColor: "ed_close",
  limitColor: "ed_limit",
  offColor: "ed_off",
  staffMenuColor: "sp_geral",
  staffMentionColor: "sp_mencionar",
  staffResultColor: "sp_msgs",
};

// Lê os valores de um select do modal (vazio se o select não existir)
function selectValues(interaction, id) {
  try {
    return interaction.fields.getStringSelectValues(id) ?? [];
  } catch {
    return [];
  }
}

// Insere um item numa posição (0-based) da lista
function placeAt(list, item, position) {
  const index = Math.max(0, Math.min(Number.isInteger(position) ? position : list.length, list.length));
  const copy = [...list];
  copy.splice(index, 0, item);
  return copy;
}

// Formato salvo no banco (staffRoles só quando existir)
const serializeOptions = (options) =>
  options.map((o) => {
    const doc = {
      key: o.key,
      label: o.label,
      description: o.description ?? null,
      title: o.title,
      message: o.message ?? null,
    };
    if (o.emoji) doc.emoji = o.emoji;
    if (o.staffRoles?.length) doc.staffRoles = o.staffRoles;
    return doc;
  });

// Separa o que vai ser salvo do que volta ao padrão (valor nulo)
function setOrUnset(fields) {
  const set = {};
  const unset = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value == null) unset.push(key);
    else set[key] = value;
  }
  return { set, unset };
}

// Atualiza os painéis já enviados em segundo plano (não trava a resposta)
function refreshInBackground(interaction, panel) {
  refreshTicketPanels(interaction.client, panel).catch((err) =>
    console.error("[TICKET CONFIG] Erro ao atualizar painéis:", err.message)
  );
}

// ---------- telas ----------

// Liga/desliga geral do sistema de tickets (campo ticketsEnabled do GuildConfig; padrão: ligado)
async function isTicketsEnabled(guildId) {
  const cfg = await GuildConfig.findOne({ guildId }).select("ticketsEnabled").lean();
  return cfg?.ticketsEnabled !== false;
}

async function homeView(guild) {
  const panels = await listPanels(guild.id);
  const openByPanel = {};
  for (const panel of panels) openByPanel[panel.id] = await countOpen(guild.id, panel.id);
  return buildTicketHome({ panels, openByPanel, enabled: await isTicketsEnabled(guild.id) });
}

async function managerView(interaction, panel, opts = {}) {
  trackView(interaction, panel.id, "geral", opts);
  return buildPanelManager({ panel, open: await countOpen(interaction.guild.id, panel.id) });
}

async function missingPanel(interaction) {
  const payload = { content: "Esse painel não existe mais.", flags: EPHEMERAL };
  return interaction.replied || interaction.deferred
    ? interaction.followUp(payload)
    : interaction.reply(payload);
}

// Chamado pelo menu Moderação > Tickets
async function openTicketHome(interaction) {
  if (!(await guard(interaction))) return;
  return interaction.update({ components: await homeView(interaction.guild) });
}

// ---------- imagens (upload + manter/remover + links) ----------

const IMAGE_SCOPES = {
  panel: {
    modalAction: "tcfg_modal_a_images",
    sources: (p) => p.panelSources,
    field: "panelImages",
    posField: "panelImagesPos",
    thumbField: "panelThumb",
    thumbModal: "tcfg_modal_a_thumb",
    section: "imagens_painel",
    refresh: true,
  },
  internal: {
    modalAction: "tcfg_modal_i_images",
    sources: (p) => p.internalSources,
    field: "internalImages",
    posField: "internalImagesPos",
    thumbField: "internalThumb",
    thumbModal: "tcfg_modal_i_thumb",
    section: "imagens_interno",
    refresh: false,
  },
};

// Imagem de canto: um arquivo enviado ou um link. Nada preenchido = mantém a atual.

async function handleThumbModal(interaction, scope, panelId) {
  const cfg = IMAGE_SCOPES[scope];
  const before = await getPanel(panelId);
  if (!before) return missingPanel(interaction);

  await interaction.deferUpdate();

  const uploaded = interaction.fields.getUploadedFiles("upload", false);
  const files = uploaded ? [...uploaded.values()].slice(0, 1) : [];
  const { urls } = parseImageUrls(interaction.fields.getTextInputValue("link"));

  let source = null;
  let note = null;
  if (files.length) {
    const { stored, rejected } = await saveUploads({
      guildId: interaction.guild.id,
      panelId,
      scope,
      files,
      existingSources: [],
      room: 1,
    });
    if (stored.length) source = `db:${stored[0]}`;
    else note = rejected.join("\n");
  } else if (urls.length) {
    source = urls[0];
  } else if (interaction.fields.getTextInputValue("link")?.trim()) {
    note = "Esse link não parece uma imagem válida (use http/https).";
  }

  let panel = before;
  if (source) {
    const old = before[cfg.thumbField];
    panel = await updatePanel(panelId, { [cfg.thumbField]: source });
    if (old && old !== source) await deleteUploads([old]).catch(() => {});
  }

  await interaction.editReply({ components: viewSection(interaction, cfg.section, panel, interaction.guild) });
  if (source && cfg.refresh) refreshInBackground(interaction, panel);
  if (note) await warn(interaction, `• ${note}`.slice(0, 1900));
}

async function handleImagesModal(interaction, scope, panelId) {
  const cfg = IMAGE_SCOPES[scope];
  const guildId = interaction.guild.id;

  const before = await getPanel(panelId);
  if (!before) return missingPanel(interaction);

  // Baixar os arquivos pode levar alguns segundos
  await interaction.deferUpdate();

  const current = cfg.sources(before);
  const keepIndexes = new Set(selectValues(interaction, "keep"));
  const kept = current.filter((_, index) => keepIndexes.has(String(index)));
  const removed = current.filter((_, index) => !keepIndexes.has(String(index)));

  // 1) arquivos enviados
  const uploaded = interaction.fields.getUploadedFiles("upload", false);
  const { stored, rejected } = await saveUploads({
    guildId,
    panelId,
    scope,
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

  const finalSources = [...kept, ...uploadedSources, ...newLinks];
  const panel = finalSources.length
    ? await updatePanel(panelId, { [cfg.field]: finalSources })
    : await updatePanel(panelId, {}, [cfg.field]);

  await deleteUploads(removed).catch((err) =>
    console.error("[TICKET IMAGENS] Erro ao apagar imagens removidas:", err.message)
  );

  await interaction.editReply({ components: viewSection(interaction, cfg.section, panel, interaction.guild) });
  if (cfg.refresh) refreshInBackground(interaction, panel);

  const notes = [...rejected];
  if (ignoredLinks) notes.push(`${ignoredLinks} link(s) ignorados (inválidos ou acima do limite).`);
  if (notes.length) await warn(interaction, notes.map((n) => `• ${n}`).join("\n").slice(0, 1900));
}

// ---------- botões ----------

async function handleTicketConfigButton(interaction) {
  if (!(await guard(interaction))) return;
  const { action, id, extra } = parse(interaction.customId);
  const { guild } = interaction;

  // Ações que não dependem de um painel
  if (action === "tcfg_home") {
    return interaction.update({ components: await homeView(guild) });
  }

  if (action === "tcfg_master") {
    const enabled = await isTicketsEnabled(guild.id);
    await GuildConfig.findOneAndUpdate(
      { guildId: guild.id },
      { $set: { ticketsEnabled: !enabled } },
      { upsert: true, setDefaultsOnInsert: true }
    );
    return interaction.update({ components: await homeView(guild) });
  }

  if (action === "tcfg_new") {
    const panels = await listPanels(guild.id);
    if (panels.length >= MAX_PANELS) {
      return interaction.reply({
        content: `Você já atingiu o limite de ${MAX_PANELS} painéis. Exclua algum para criar outro.`,
        flags: EPHEMERAL,
      });
    }
    return interaction.showModal(buildNewPanelModal());
  }

  const panel = await getPanel(id);
  if (!panel) return missingPanel(interaction);

  switch (action) {
    case "tcfg_manage":
      return interaction.update({ components: await managerView(interaction, panel) });

    case "tcfg_go":
      if (extra === "geral") return interaction.update({ components: await managerView(interaction, panel) });
      return interaction.update({ components: viewSection(interaction, extra, panel, guild) });

    // Voltar: volta para a tela em que a pessoa estava (ou para a tela padrão do botão)
    case "tcfg_back": {
      const target = popView(interaction, panel.id, extra || "geral");
      if (target === "geral") return interaction.update({ components: await managerView(interaction, panel) });
      return interaction.update({ components: buildSection(target, panel, guild) });
    }

    // Botão "+" do bloco: as mensagens dos tickets têm um bloco só
    case "tcfg_blk":
      return interaction.reply({
        content: "Cada mensagem dos tickets tem 1 bloco (container). Texto, mídia e aparência são editados nas opções do editor.",
        flags: EPHEMERAL,
      });

    case "tcfg_prev": {
      const V2_EPHEMERAL = MessageFlags.IsComponentsV2 | EPHEMERAL;
      const media = await loadTicketMedia(panel, { withData: true });

      // Prévia do ticket dentro do tópico (com os textos, imagens e cor do ticket interno)
      if (extra === "interno") {
        const option = panel.options[0];
        return interaction.reply({
          components: [
            buildTicketContainer({
              panel,
              option,
              author: interaction.user,
              record: { number: 1, createdAt: new Date() },
              guildName: guild.name,
              media,
            }),
          ],
          files: media.internal.files,
          flags: V2_EPHEMERAL,
        });
      }

      // Prévia da mensagem enviada quando a equipe assume o ticket
      if (extra === "claimed") {
        return interaction.reply({
          components: buildClaimedMessage({
            panel,
            staffId: interaction.user.id,
            authorId: interaction.user.id,
            timestamp: Math.floor(Date.now() / 1000),
            guildName: guild.name,
          }),
          flags: V2_EPHEMERAL,
        });
      }

      // Prévia do aviso de fora do horário
      if (extra === "off") {
        return interaction.reply({ components: buildOffHours(panel), flags: V2_EPHEMERAL });
      }

      // Prévia das mensagens do sistema: confirmação, finalizar e limite
      if (extra === "system") {
        const url = `https://discord.com/channels/${guild.id}/${interaction.channelId}`;
        const vars = {
          user: `<@${interaction.user.id}>`,
          username: interaction.user.username,
          option: panel.options[0]?.label ?? "",
          server: guild.name,
          number: 1,
          panel: panel.name,
        };
        await interaction.reply({ components: buildTicketCreatedEphemeral(panel, url, vars), flags: V2_EPHEMERAL });
        await interaction
          .followUp({ components: buildCloseConfirm(panel, panel.id, panel.options[0]?.key ?? "geral"), flags: V2_EPHEMERAL })
          .catch(() => {});
        return interaction
          .followUp({ components: buildLimitReached(panel, [{ threadId: interaction.channelId }]), flags: V2_EPHEMERAL })
          .catch(() => {});
      }

      const view = buildTicketPanelMessage(panel, media, { preview: true });
      return interaction.reply({
        components: view.components,
        embeds: view.embeds,
        files: media.panel.files,
        flags: view.flags | EPHEMERAL,
      });
    }

    // ----- aparência -----
    case "tcfg_a_text":
      return interaction.showModal(buildAppearanceTextModal(panel));
    case "tcfg_a_color":
      return interaction.showModal(buildColorModal(panel));
    case "tcfg_a_images":
      return interaction.update({ components: viewSection(interaction, "imagens_painel", panel, guild) });
    case "tcfg_a_info": {
      const updated = await updatePanel(id, { showInfo: !panel.showInfo });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "aparencia", updated, guild) });
    }

    case "tcfg_a_wide": {
      const updated = await updatePanel(id, { panelWide: !panel.panelWide });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "painel_visual", updated, guild) });
    }

    // ----- abertura -----
    case "tcfg_m_btn":
      return interaction.showModal(buildButtonModal(panel));
    case "tcfg_m_ph":
      return interaction.showModal(buildPlaceholderModal(panel));

    // ----- opções do menu -----
    case "tcfg_o_add":
      return interaction.showModal(
        buildOptionModal({
          customId: `tcfg_modal_o_add:${panel.id}`,
          title: "Nova opção",
          options: panel.options,
          position: panel.options.length,
        })
      );

    case "tcfg_o_edit": {
      const option = panel.options.find((o) => o.key === extra);
      if (!option) {
        return interaction.reply({ content: "Essa opção não existe mais.", flags: EPHEMERAL });
      }
      return interaction.showModal(
        buildOptionModal({
          customId: `tcfg_modal_o_edit:${panel.id}:${option.key}`,
          title: panel.mode === "button" ? "Conteúdo do ticket" : "Editar opção",
          option,
          options: panel.options,
          position: panel.options.findIndex((o) => o.key === option.key),
          simple: panel.mode === "button",
        })
      );
    }

    case "tcfg_o_emoji": {
      const option = panel.options.find((o) => o.key === extra);
      if (!option) {
        return interaction.reply({ content: "Essa opção não existe mais.", flags: EPHEMERAL });
      }
      return interaction.showModal(buildOptionEmojiModal(panel, option, interaction.guild));
    }

    case "tcfg_o_del": {
      if (panel.options.length <= 1) {
        return interaction.reply({ content: "O painel precisa ter pelo menos uma opção.", flags: EPHEMERAL });
      }
      const updated = await updatePanel(id, {
        options: serializeOptions(panel.options.filter((o) => o.key !== extra)),
      });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "opcoes", updated, guild) });
    }

    case "tcfg_o_rolesreset": {
      const options = panel.options.map((o) => (o.key === extra ? { ...o, staffRoles: null } : o));
      const updated = await updatePanel(id, { options: serializeOptions(options) });
      const option = updated.options.find((o) => o.key === extra);
      return interaction.update({ components: buildOptionDetail(updated, option) });
    }

    // ----- ticket interno -----
    case "tcfg_i_text":
      return interaction.showModal(buildInternalTextModal(panel));

    // ----- reivindicação -----
    case "tcfg_c_auto": {
      const updated = await updatePanel(id, { autoClaim: !panel.autoClaim });
      return interaction.update({ components: viewSection(interaction, "reivindicacao", updated, guild) });
    }
    case "tcfg_c_text":
      return interaction.showModal(buildClaimedTextModal(panel));

    // Título da opção (o texto grande dentro do ticket, ex: SUPORTE)
    case "tcfg_i_opttitle": {
      if (panel.options.length === 1) {
        return interaction.showModal(buildOptionTitleModal(panel, panel.options[0]));
      }
      const pick = new StringSelectMenuBuilder()
        .setCustomId(`tcfg_i_opttitle_pick:${panel.id}`)
        .setPlaceholder("Selecione a opção")
        .addOptions(
          panel.options.slice(0, 25).map((o) => ({
            label: o.label.slice(0, 100),
            description: `Título atual: ${o.title === "" ? "sem título" : o.title}`.slice(0, 100),
            value: o.key,
          }))
        );
      return interaction.reply({
        content: "Qual opção você quer editar o título?",
        components: [new ActionRowBuilder().addComponents(pick)],
        flags: EPHEMERAL,
      });
    }
    case "tcfg_i_images":
      return interaction.update({ components: viewSection(interaction, "imagens_interno", panel, guild) });

    // ----- tela de imagens (principais + imagem de canto) -----
    case "tcfg_im": {
      const [scope, op] = String(extra ?? "").split("_");
      const cfg = IMAGE_SCOPES[scope];
      if (!cfg) return;

      if (op === "main") {
        return interaction.showModal(
          buildImagesModal({
            customId: `${cfg.modalAction}:${panel.id}`,
            title: scope === "panel" ? "Imagens do painel" : "Imagens do ticket interno",
            current: await describeSources(cfg.sources(panel)),
          })
        );
      }

      if (op === "thumb") {
        return interaction.showModal(
          buildThumbModal({
            customId: `${cfg.thumbModal}:${panel.id}`,
            title: "Imagem de canto",
            hasCurrent: Boolean(panel[cfg.thumbField]),
          })
        );
      }

      let updated;
      if (op === "up" || op === "down") {
        updated = await updatePanel(id, { [cfg.posField]: op === "up" ? "above" : "below" });
      } else if (op === "clear") {
        await deleteUploads(cfg.sources(panel)).catch(() => {});
        updated = await updatePanel(id, {}, [cfg.field]);
      } else if (op === "xthumb") {
        if (panel[cfg.thumbField]) await deleteUploads([panel[cfg.thumbField]]).catch(() => {});
        updated = await updatePanel(id, {}, [cfg.thumbField]);
      } else {
        return;
      }

      await interaction.update({ components: viewSection(interaction, cfg.section, updated, guild) });
      if (cfg.refresh) refreshInBackground(interaction, updated);
      return;
    }
    case "tcfg_i_chanreset": {
      const updated = await updatePanel(id, {}, ["ticketChannelId"]);
      return interaction.update({ components: viewSection(interaction, "canais", updated, guild) });
    }
    case "tcfg_i_authorline": {
      const updated = await updatePanel(id, { showAuthorLine: !panel.showAuthorLine });
      return interaction.update({ components: viewSection(interaction, "interno_exibicao", updated, guild) });
    }
    case "tcfg_i_optline": {
      const updated = await updatePanel(id, { showOptionLine: !panel.showOptionLine });
      return interaction.update({ components: viewSection(interaction, "interno_exibicao", updated, guild) });
    }
    case "tcfg_i_footer": {
      const updated = await updatePanel(id, { showTicketFooter: !panel.showTicketFooter });
      return interaction.update({ components: viewSection(interaction, "interno_exibicao", updated, guild) });
    }

    // ----- mensagens do sistema (abrir / finalizar / limite) -----
    // ----- botões Assumir / Finalizar -----
    case "tcfg_tb":
      return interaction.showModal(buildTicketActionModal(panel, extra));
    case "tcfg_tbreset": {
      const updated = await updatePanel(id, {}, [
        "claimButtonLabel",
        "claimedButtonLabel",
        "claimButtonEmoji",
        "claimButtonStyle",
        "closeButtonLabel",
        "closeButtonEmoji",
        "closeButtonStyle",
      ]);
      return interaction.update({ components: viewSection(interaction, "interno_botoes", updated, guild) });
    }

    case "tcfg_su_text":
      return interaction.showModal(buildSuccessTextModal(panel));
    case "tcfg_su_btn":
      return interaction.showModal(buildSuccessButtonModal(panel));
    case "tcfg_su_toggle": {
      const updated = await updatePanel(id, { successButtonEnabled: !panel.successButtonEnabled });
      return interaction.update({ components: viewSection(interaction, "ed_success", updated, guild) });
    }
    case "tcfg_cc_text":
      return interaction.showModal(buildCloseConfirmTextModal(panel));
    case "tcfg_hours":
      return interaction.showModal(require("../ui/ticketConfigModals").buildHoursModal(panel));
    case "tcfg_off_text":
      return interaction.showModal(require("../ui/ticketConfigModals").buildOffTextModal(panel));
    case "tcfg_lim_text":
      return interaction.showModal(buildLimitTextModal(panel));
    case "tcfg_color": {
      if (!COLOR_FIELDS.has(extra)) return;
      return interaction.showModal(buildFieldColorModal(panel, extra));
    }

    // ----- painel staff -----
    case "tcfg_sp_edit": {
      if (!STAFF_GROUPS[extra]) return;
      return interaction.showModal(buildStaffGroupModal(panel, extra));
    }
    case "tcfg_sp_tg": {
      const toggle = STAFF_TOGGLES[extra];
      if (!toggle) return;
      const updated = await updatePanel(id, { [`staff.${extra}`]: !panel.staff[extra] });
      return interaction.update({ components: viewSection(interaction, toggle.section, updated, guild) });
    }
    case "tcfg_sp_catreset": {
      const updated = await updatePanel(id, {}, ["staff.callCategoryId"]);
      return interaction.update({ components: viewSection(interaction, "sp_call", updated, guild) });
    }

    // ----- cargos -----
    case "tcfg_r_reset": {
      const field = extra === "attend" ? "attendRoles" : "mentionRoles";
      const updated = await updatePanel(id, {}, [field]);
      return interaction.update({ components: viewSection(interaction, "cargos", updated, guild) });
    }

    // ----- regras -----
    case "tcfg_g_limit":
      return interaction.showModal(buildLimitModal(panel));
    case "tcfg_g_reason": {
      const updated = await updatePanel(id, { askReason: !panel.askReason });
      return interaction.update({ components: viewSection(interaction, "regras", updated, guild) });
    }
    case "tcfg_g_confirm": {
      const updated = await updatePanel(id, { confirmClose: !panel.confirmClose });
      return interaction.update({ components: viewSection(interaction, "regras", updated, guild) });
    }
    case "tcfg_g_enabled": {
      // O liga/desliga fica no cabeçalho de todas as telas do painel: volta para a tela de onde veio
      const updated = await updatePanel(id, { enabled: !panel.enabled });
      refreshInBackground(interaction, updated);
      if (!extra || extra === "geral") return interaction.update({ components: await managerView(interaction, updated) });
      return interaction.update({ components: viewSection(interaction, extra, updated, guild) });
    }

    // ----- publicação -----
    case "tcfg_s_refresh": {
      await interaction.deferUpdate();
      await refreshTicketPanels(interaction.client, panel);
      const updated = await getPanel(id);
      return interaction.editReply({ components: viewSection(interaction, "publicacao", updated, guild) });
    }
    case "tcfg_s_clear": {
      await interaction.deferUpdate();
      await deleteSentPanels(interaction.client, panel);
      const updated = await getPanel(id);
      return interaction.editReply({ components: viewSection(interaction, "publicacao", updated, guild) });
    }

    // ----- gerenciar -----
    case "tcfg_x_rename":
      return interaction.showModal(buildRenameModal(panel));

    case "tcfg_x_dup": {
      const panels = await listPanels(guild.id);
      if (panels.length >= MAX_PANELS) {
        return interaction.reply({
          content: `Você já atingiu o limite de ${MAX_PANELS} painéis.`,
          flags: EPHEMERAL,
        });
      }
      await interaction.deferUpdate();

      const copy = await createPanel(guild.id, {
        name: `${panel.name} (cópia)`.slice(0, 50),
        mode: panel.mode,
        enabled: panel.enabled,
        title: panel.title,
        description: panel.description,
        footer: panel.footer,
        color: panel.color,
        showInfo: panel.showInfo,
        placeholder: panel.placeholder === DEFAULTS.placeholder ? null : panel.placeholder,
        buttonLabel: panel.buttonLabel === DEFAULTS.buttonLabel ? null : panel.buttonLabel,
        buttonStyle: panel.buttonStyle,
        options: serializeOptions(panel.options),
        internalHeading: panel.internalHeading === DEFAULTS.internalHeading ? null : panel.internalHeading,
        internalMessage: panel.internalMessage === DEFAULTS.internalMessage ? null : panel.internalMessage,
        claimedMessage: panel.claimedMessage === DEFAULTS.claimedMessage ? null : panel.claimedMessage,
        claimedFooter: panel.claimedFooter === DEFAULTS.claimedFooter ? null : panel.claimedFooter,
        autoClaim: panel.autoClaim,
        threadName: panel.threadName === DEFAULTS.threadName ? null : panel.threadName,
        ticketChannelId: panel.ticketChannelId,
        archiveMinutes: panel.archiveMinutes,
        ...(panel.custom.attendRoles ? { attendRoles: panel.attendRoles } : {}),
        ...(panel.custom.mentionRoles ? { mentionRoles: panel.mentionRoles } : {}),
        maxPerUser: panel.maxPerUser,
        askReason: panel.askReason,
        confirmClose: panel.confirmClose,
        ...(panel.staffRaw ? { staff: panel.staffRaw } : {}),
        ...(panel.staffMenuColor != null ? { staffMenuColor: panel.staffMenuColor } : {}),
        ...(panel.staffMentionColor != null ? { staffMentionColor: panel.staffMentionColor } : {}),
        ...(panel.staffResultColor != null ? { staffResultColor: panel.staffResultColor } : {}),
      });

      // As imagens enviadas são copiadas para o painel novo ficar independente
      const [panelImages, internalImages, panelThumbs, internalThumbs] = await Promise.all([
        cloneUploads(panel.panelSources, copy.id, "panel"),
        cloneUploads(panel.internalSources, copy.id, "internal"),
        cloneUploads(panel.panelThumb ? [panel.panelThumb] : [], copy.id, "panel"),
        cloneUploads(panel.internalThumb ? [panel.internalThumb] : [], copy.id, "internal"),
      ]);
      const set = {};
      if (panelImages.length) set.panelImages = panelImages;
      if (internalImages.length) set.internalImages = internalImages;
      if (panel.panelImagesPos !== "above") set.panelImagesPos = panel.panelImagesPos;
      if (panel.internalImagesPos !== "below") set.internalImagesPos = panel.internalImagesPos;
      if (panelThumbs[0]) set.panelThumb = panelThumbs[0];
      if (internalThumbs[0]) set.internalThumb = internalThumbs[0];
      const finalCopy = Object.keys(set).length ? await updatePanel(copy.id, set) : copy;

      return interaction.editReply({ components: await managerView(interaction, finalCopy) });
    }

    case "tcfg_x_del":
      return interaction.update({
        components: buildDeleteConfirm(panel, await countOpen(guild.id, panel.id)),
      });

    case "tcfg_x_delok": {
      await interaction.deferUpdate();
      await deleteSentPanels(interaction.client, panel);
      await deleteUploads(
        [...panel.panelSources, ...panel.internalSources, panel.panelThumb, panel.internalThumb].filter(Boolean)
      ).catch(() => {});
      await deletePanelDoc(panel.id);
      return interaction.editReply({ components: await homeView(guild) });
    }

    default:
      return;
  }
}

// ---------- selects (texto, cargo e canal) ----------

async function handleTicketConfigSelect(interaction) {
  if (!(await guard(interaction))) return;
  const { action, id, extra } = parse(interaction.customId);
  const { guild } = interaction;

  // Escolheu um painel na lista
  if (action === "tcfg_pick") {
    const panel = await getPanel(interaction.values[0]);
    if (!panel) return missingPanel(interaction);
    return interaction.update({ components: await managerView(interaction, panel, { reset: true }) });
  }

  const panel = await getPanel(id);
  if (!panel) return missingPanel(interaction);

  switch (action) {
    case "tcfg_manage_sel":
      if (interaction.values[0] === "rename") return interaction.showModal(buildRenameModal(panel));
      return interaction.update({ components: buildDeleteConfirm(panel, await countOpen(guild.id, panel.id)) });

    case "tcfg_sect":
      if (interaction.values[0] === "geral") return interaction.update({ components: await managerView(interaction, panel) });
      return interaction.update({ components: viewSection(interaction, interaction.values[0], panel, guild) });

    case "tcfg_a_format": {
      const format = interaction.values[0];
      if (!PANEL_FORMATS[format]) return;
      const updated = await updatePanel(id, { panelFormat: format });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "painel_visual", updated, guild) });
    }

    case "tcfg_a_preset": {
      const preset = COLOR_PRESETS[interaction.values[0]];
      if (!preset) return;
      const updated =
        preset.value == null ? await updatePanel(id, {}, ["color"]) : await updatePanel(id, { color: preset.value });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "painel_visual", updated, guild) });
    }

    case "tcfg_m_mode": {
      const mode = interaction.values[0] === "button" ? "button" : "select";
      const updated = await updatePanel(id, { mode });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "abertura", updated, guild) });
    }

    case "tcfg_i_arch": {
      const minutes = Number(interaction.values[0]);
      if (!ARCHIVE_OPTIONS[minutes]) return;
      const updated = await updatePanel(id, { archiveMinutes: minutes });
      return interaction.update({ components: viewSection(interaction, "interno", updated, guild) });
    }

    case "tcfg_o_rm": {
      const toRemove = new Set(interaction.values);
      const remaining = panel.options.filter((o) => !toRemove.has(o.key));
      if (!remaining.length) {
        return interaction.reply({ content: "O painel precisa ter pelo menos uma opção.", flags: EPHEMERAL });
      }
      const updated = await updatePanel(id, { options: serializeOptions(remaining) });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "opcoes", updated, guild) });
    }

    case "tcfg_o_pick": {
      const option = panel.options.find((o) => o.key === interaction.values[0]);
      if (!option) return missingPanel(interaction);
      return interaction.update({ components: buildOptionDetail(panel, option) });
    }

    case "tcfg_i_opttitle_pick": {
      const option = panel.options.find((o) => o.key === interaction.values[0]);
      if (!option) return missingPanel(interaction);
      return interaction.showModal(buildOptionTitleModal(panel, option));
    }

    case "tcfg_o_roles": {
      const roles = interaction.values;
      const options = panel.options.map((o) =>
        o.key === extra ? { ...o, staffRoles: roles.length ? roles : null } : o
      );
      const updated = await updatePanel(id, { options: serializeOptions(options) });
      const option = updated.options.find((o) => o.key === extra);
      return interaction.update({ components: buildOptionDetail(updated, option) });
    }

    case "tcfg_r_attend": {
      const updated = await updatePanel(id, { attendRoles: interaction.values });
      return interaction.update({ components: viewSection(interaction, "cargos", updated, guild) });
    }

    case "tcfg_r_mention": {
      const updated = await updatePanel(id, { mentionRoles: interaction.values });
      return interaction.update({ components: viewSection(interaction, "cargos", updated, guild) });
    }

    case "tcfg_sp_opts": {
      const picked = new Set(interaction.values);
      const set = {};
      for (const [key, toggle] of Object.entries(OPTION_TOGGLES)) set[`staff.${toggle}`] = picked.has(key);
      const updated = await updatePanel(id, set);
      return interaction.update({ components: viewSection(interaction, "painelstaff", updated, guild) });
    }

    case "tcfg_sp_fmt": {
      const format = interaction.values[0];
      if (!MENTION_FORMATS[format]) return;
      const updated = await updatePanel(id, { "staff.mentionFormat": format });
      return interaction.update({ components: viewSection(interaction, "sp_mencionar", updated, guild) });
    }

    case "tcfg_sp_cat": {
      const updated = await updatePanel(id, { "staff.callCategoryId": interaction.values[0] });
      return interaction.update({ components: viewSection(interaction, "sp_call", updated, guild) });
    }

    case "tcfg_i_chan": {
      const updated = await updatePanel(id, { ticketChannelId: interaction.values[0] });
      return interaction.update({ components: viewSection(interaction, "canais", updated, guild) });
    }

    case "tcfg_s_send": {
      const channel = guild.channels.cache.get(interaction.values[0]);
      const canSend = channel
        ?.permissionsFor(guild.members.me)
        ?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
      if (!canSend) {
        return interaction.reply({
          content: "Eu não tenho permissão para ver e enviar mensagens nesse canal.",
          flags: EPHEMERAL,
        });
      }

      await interaction.deferUpdate();
      try {
        await sendTicketPanel(channel, panel);
      } catch (err) {
        console.error("[TICKET CONFIG] Erro ao enviar painel:", err);
        await warn(interaction, "Não consegui enviar o painel nesse canal. Verifique minhas permissões.");
      }
      const updated = await getPanel(id);
      return interaction.editReply({ components: viewSection(interaction, "publicacao", updated, guild) });
    }

    default:
      return;
  }
}

// ---------- modais ----------

async function handleTicketConfigModal(interaction) {
  if (!(await guard(interaction))) return;
  const { action, id, extra } = parse(interaction.customId);
  const { guild } = interaction;
  const field = (name) => interaction.fields.getTextInputValue(name);
  // Select "Não usar texto padrão": campo vazio + marcado = salva "" (sem texto); vazio sem marcar = padrão (null)
  const blank = new Set(selectValues(interaction, "blank"));
  const textOrBlank = (name) => clean(field(name)) ?? (blank.has(name) ? "" : null);
  // Modal de opção (sem espaço para o select): "-" = sem texto
  const dashText = (name) => {
    const v = clean(field(name));
    return v === "-" ? "" : v;
  };

  // Criar painel não depende de um painel existente
  if (action === "tcfg_modal_new") {
    const name = clean(field("name"));
    if (!name) return interaction.reply({ content: "Informe um nome para o painel.", flags: EPHEMERAL });

    const panels = await listPanels(guild.id);
    if (panels.length >= MAX_PANELS) {
      return interaction.reply({ content: `Limite de ${MAX_PANELS} painéis atingido.`, flags: EPHEMERAL });
    }

    const mode = selectValues(interaction, "mode")[0] === "button" ? "button" : "select";
    const options =
      mode === "button"
        ? [{ key: "geral", label: name.slice(0, 100), description: null, title: name.toUpperCase().slice(0, 100), message: null }]
        : serializeOptions(defaultOptions());

    const panel = await createPanel(guild.id, {
      name,
      mode,
      title: name,
      description: DEFAULTS.description,
      options,
    });
    return interaction.update({ components: await managerView(interaction, panel) });
  }

  if (action === "tcfg_modal_a_images") return handleImagesModal(interaction, "panel", id);
  if (action === "tcfg_modal_i_images") return handleImagesModal(interaction, "internal", id);
  if (action === "tcfg_modal_a_thumb") return handleThumbModal(interaction, "panel", id);
  if (action === "tcfg_modal_i_thumb") return handleThumbModal(interaction, "internal", id);

  const panel = await getPanel(id);
  if (!panel) return missingPanel(interaction);

  switch (action) {
    case "tcfg_modal_x_rename": {
      const name = clean(field("name"));
      if (!name) return interaction.reply({ content: "Informe um nome.", flags: EPHEMERAL });
      const updated = await updatePanel(id, { name });
      return interaction.update({ components: await managerView(interaction, updated) });
    }

    // ----- aparência -----
    case "tcfg_modal_a_text": {
      const { set, unset } = setOrUnset({
        title: clean(field("title")),
        description: clean(field("description")),
        footer: clean(field("footer")),
      });
      const updated = await updatePanel(id, set, unset);
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "aparencia", updated, guild) });
    }

    case "tcfg_modal_a_color": {
      const hex = clean(field("hex"));
      let color;
      if (hex) {
        color = parseHexColor(hex);
        if (color == null) {
          return interaction.reply({
            content: "Cor inválida. Use o formato #RRGGBB, por exemplo #00c853.",
            flags: EPHEMERAL,
          });
        }
      } else {
        color = COLOR_PRESETS[selectValues(interaction, "preset")[0]]?.value ?? null;
      }
      const updated =
        color == null ? await updatePanel(id, {}, ["color"]) : await updatePanel(id, { color });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "painel_visual", updated, guild) });
    }

    // ----- abertura -----
    case "tcfg_modal_m_btn": {
      const label = clean(field("label"));
      if (!label) return interaction.reply({ content: "Informe o texto do botão.", flags: EPHEMERAL });
      const style = selectValues(interaction, "style")[0] ?? "primary";
      const updated = await updatePanel(id, { buttonLabel: label, buttonStyle: style });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "abertura", updated, guild) });
    }

    case "tcfg_modal_m_ph": {
      const { set, unset } = setOrUnset({ placeholder: textOrBlank("placeholder") });
      const updated = await updatePanel(id, set, unset);
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "abertura", updated, guild) });
    }

    // ----- ticket interno -----
    case "tcfg_modal_i_text": {
      const { set, unset } = setOrUnset({
        internalHeading: textOrBlank("heading"),
        internalMessage: textOrBlank("message"),
        threadName: clean(field("thread")),
      });
      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, "interno", updated, guild) });
    }

    case "tcfg_modal_c_text": {
      const { set, unset } = setOrUnset({
        claimedMessage: textOrBlank("message"),
        claimedFooter: textOrBlank("footer"),
      });
      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, "reivindicacao", updated, guild) });
    }

    case "tcfg_modal_i_opttitle": {
      const current = panel.options.find((o) => o.key === extra);
      if (!current) return interaction.reply({ content: "Essa opção não existe mais.", flags: EPHEMERAL });

      const title = dashText("title") ?? current.label.toUpperCase().slice(0, 100);
      const options = panel.options.map((o) => (o.key === extra ? { ...o, title } : o));
      const updated = await updatePanel(id, { options: serializeOptions(options) });
      refreshInBackground(interaction, updated);
      return interaction.reply({
        content: `Título de **${current.label}** atualizado. Vale para os próximos tickets abertos.`,
        flags: EPHEMERAL,
      });
    }

    // ----- mensagem de sucesso -----
    case "tcfg_modal_su_text": {
      const { set, unset } = setOrUnset({
        successTitle: textOrBlank("title"),
        successMessage: textOrBlank("message"),
      });
      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, "ed_success", updated, guild) });
    }

    case "tcfg_modal_tb": {
      const isClaim = extra === "claim";
      const emoji = clean(field("emoji"));
      // Um emoji que o bot não alcança faria o Discord recusar a mensagem do ticket inteira
      if (emoji) {
        const check = await parseEmojiInput(emoji, interaction.client);
        if (!check.ok || parseOptionEmoji(emoji).error) {
          return interaction.reply({
            content: check.error ?? "Emoji inválido. Use um emoji direto (como 🎫) ou o formato `<:nome:id>`.",
            flags: EPHEMERAL,
          });
        }
      }
      const prefix = isClaim ? "claim" : "close";
      const { set, unset } = setOrUnset({
        [`${prefix}ButtonLabel`]: clean(field("label")),
        [`${prefix}ButtonEmoji`]: emoji,
        [`${prefix}ButtonStyle`]: selectValues(interaction, "style")[0] ?? null,
        ...(isClaim ? { claimedButtonLabel: clean(field("claimed")) } : {}),
      });
      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, "interno_botoes", updated, guild) });
    }

    case "tcfg_modal_su_btn": {
      const { set, unset } = setOrUnset({ successButtonLabel: clean(field("label")) });
      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, "ed_success", updated, guild) });
    }

    case "tcfg_modal_cc_text": {
      const { set, unset } = setOrUnset({
        closeConfirmTitle: textOrBlank("title"),
        closeConfirmMessage: textOrBlank("message"),
        closeConfirmButtonLabel: clean(field("button")),
      });
      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, "ed_close", updated, guild) });
    }

    case "tcfg_modal_hours": {
      const start = field("start").trim();
      const end = field("end").trim();
      const tz = field("tz").trim();
      if (minutes(start) == null || minutes(end) == null || !validZone(tz)) {
        return interaction.reply({ content: "Use horários no formato HH:MM e um fuso válido, como America/Sao_Paulo.", flags: EPHEMERAL });
      }
      const opts = new Set(interaction.fields.getCheckboxGroup("opts"));
      const hours = { start, end, tz, on: opts.has("on"), block: opts.has("block"), noSat: opts.has("noSat"), noSun: opts.has("noSun") };
      const updated = await updatePanel(id, { hours });
      return interaction.update({ components: viewSection(interaction, "atendimento", updated, guild) });
    }

    case "tcfg_modal_off_text": {
      const updated = await updatePanel(id, { offTitle: clean(field("title")) ?? null, offMessage: clean(field("message")) ?? "" });
      return interaction.update({ components: viewSection(interaction, "ed_off", updated, guild) });
    }

    case "tcfg_modal_lim_text": {
      const { set, unset } = setOrUnset({
        limitTitle: textOrBlank("title"),
        limitMessage: textOrBlank("message"),
      });
      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, "ed_limit", updated, guild) });
    }

    // ----- cor genérica (ticket, assumido, sucesso, exclusão, limite) -----
    case "tcfg_modal_color": {
      if (!COLOR_FIELDS.has(extra)) return;
      const hex = clean(field("hex"));
      let color;
      if (hex) {
        color = parseHexColor(hex);
        if (color == null) {
          return interaction.reply({
            content: "Cor inválida. Use o formato #RRGGBB, por exemplo #00c853.",
            flags: EPHEMERAL,
          });
        }
      } else {
        color = COLOR_PRESETS[selectValues(interaction, "preset")[0]]?.value ?? null;
      }
      const updated = await updatePanel(id, { [extra]: color });
      return interaction.update({ components: viewSection(interaction, COLOR_FIELD_SECTION[extra], updated, guild) });
    }

    // ----- regras -----
    // ----- painel staff (textos de um grupo) -----
    case "tcfg_modal_sp": {
      const group = STAFF_GROUPS[extra];
      if (!group) return;

      const set = {};
      const unset = [];
      for (const key of group.fields) {
        const spec = STAFF_FIELDS[key];
        const value = clean(field(key));

        if (value == null || (value === "-" && !spec.blankable)) {
          unset.push(`staff.${key}`); // vazio = volta ao padrão
        } else if (value === "-") {
          set[`staff.${key}`] = ""; // sem texto de propósito
        } else if (spec.emoji) {
          const emoji = parseOptionEmoji(value);
          if (emoji.error) {
            return interaction.reply({
              content: "Emoji inválido. Use um emoji normal (😀) ou um emoji do servidor, como <:nome:123456789012345678>.",
              flags: EPHEMERAL,
            });
          }
          set[`staff.${key}`] = emoji.value;
        } else {
          set[`staff.${key}`] = value;
        }
      }

      const updated = await updatePanel(id, set, unset);
      return interaction.update({ components: viewSection(interaction, group.section, updated, guild) });
    }

    case "tcfg_modal_g_limit": {
      const limit = Number.parseInt(field("limit").trim(), 10);
      if (!Number.isInteger(limit) || limit < 0 || limit > 10) {
        return interaction.reply({
          content: "Informe um número de 0 a 10 (0 = sem limite).",
          flags: EPHEMERAL,
        });
      }
      const updated = await updatePanel(id, { maxPerUser: limit });
      return interaction.update({ components: viewSection(interaction, "regras", updated, guild) });
    }

    // ----- opções -----
    case "tcfg_modal_o_add": {
      if (panel.options.length >= MAX_OPTIONS) {
        return interaction.reply({ content: `Limite de ${MAX_OPTIONS} opções atingido.`, flags: EPHEMERAL });
      }
      const label = clean(field("label"));
      if (!label) return interaction.reply({ content: "Informe o nome da opção.", flags: EPHEMERAL });

      const option = {
        key: makeOptionKey(label, panel.options.map((o) => o.key)),
        label,
        description: clean(field("description")),
        title: dashText("title") ?? label.toUpperCase().slice(0, 100),
        message: dashText("message"),
        staffRoles: null,
      };
      const position = Number.parseInt(selectValues(interaction, "position")[0], 10);
      const updated = await updatePanel(id, {
        options: serializeOptions(placeAt(panel.options, option, position)),
      });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: viewSection(interaction, "opcoes", updated, guild) });
    }

    case "tcfg_modal_o_edit": {
      const current = panel.options.find((o) => o.key === extra);
      if (!current) return interaction.reply({ content: "Essa opção não existe mais.", flags: EPHEMERAL });

      const label = clean(field("label"));
      if (!label) return interaction.reply({ content: "Informe o nome da opção.", flags: EPHEMERAL });

      const simple = panel.mode === "button";
      const edited = {
        ...current,
        label,
        description: simple ? current.description : clean(field("description")),
        title: dashText("title") ?? label.toUpperCase().slice(0, 100),
        message: dashText("message"),
      };

      let options;
      if (simple) {
        options = panel.options.map((o) => (o.key === extra ? edited : o));
      } else {
        const position = Number.parseInt(selectValues(interaction, "position")[0], 10);
        options = placeAt(panel.options.filter((o) => o.key !== extra), edited, position);
      }

      const updated = await updatePanel(id, { options: serializeOptions(options) });
      refreshInBackground(interaction, updated);
      return interaction.update({
        components: simple
          ? viewSection(interaction, "opcoes", updated, guild)
          : buildOptionDetail(updated, updated.options.find((o) => o.key === extra)),
      });
    }

    case "tcfg_modal_o_emoji": {
      const current = panel.options.find((o) => o.key === extra);
      if (!current) return interaction.reply({ content: "Essa opção não existe mais.", flags: EPHEMERAL });

      // Texto digitado ou emoji escolhido na lista do servidor. O campo já abre com o emoji atual:
      // se foi mudado, vale o que foi digitado; senão vale o escolhido na lista (se houver); vazio = sem emoji.
      const typed = field("emoji").trim();
      const picked = [1, 2, 3, 4].map((n) => selectValues(interaction, `emoji_s${n}`)[0]).find(Boolean);
      const raw = typed && typed !== (current.emoji ?? "") ? typed : picked || typed;

      const parsed = parseOptionEmoji(raw);
      if (parsed.error) {
        return interaction.reply({
          content: "Emoji inválido. Use um emoji direto (como 🎫) ou o formato `<:nome:id>` de um emoji do servidor.",
          flags: EPHEMERAL,
        });
      }

      const options = panel.options.map((o) => (o.key === extra ? { ...o, emoji: parsed.value } : o));
      const updated = await updatePanel(id, { options: serializeOptions(options) });
      refreshInBackground(interaction, updated);
      return interaction.update({ components: buildOptionDetail(updated, updated.options.find((o) => o.key === extra)) });
    }

    default:
      return;
  }
}

module.exports = {
  openTicketHome,
  handleTicketConfigButton,
  handleTicketConfigSelect,
  handleTicketConfigModal,
};
