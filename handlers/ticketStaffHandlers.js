const {
  MessageFlags,
  ChannelType,
  PermissionFlagsBits,
  TextInputStyle,
} = require("discord.js");
const { getPanel } = require("../utils/ticketPanelStore");
const { fallbackPanel, getOption, applyVars } = require("../utils/ticketSettings");
const { OPTION_TOGGLES } = require("../utils/ticketStaff");
const { findRecord, addMembers, removeMembers, setCall } = require("../utils/ticketRecords");
const {
  buildStaffLegacyMenu,
  buildStaffNotice,
  buildStaffAddPicker,
  buildStaffRemovePicker,
  buildStaffCallResult,
  buildStaffMentionPayload,
  buildStaffCallAnnounce,
} = require("../ui/ticketStaff");
const { modal, textLabel } = require("../ui/modalHelpers");

const V2 = MessageFlags.IsComponentsV2;
const EPHEMERAL = MessageFlags.Ephemeral;

const CALL_ALLOW = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.Connect,
  PermissionFlagsBits.Speak,
  PermissionFlagsBits.Stream,
  PermissionFlagsBits.UseVAD,
];

const creatingCalls = new Set(); // threadIds com call sendo criada (evita duas calls por clique duplo)

// ─── contexto e permissões ────────────────────────────────────────────────────

// Cargos que atendem: os do painel + os próprios da opção (mesma regra de Assumir/Finalizar)
function isStaffMember(member, panel, option) {
  const roles = [...new Set([...panel.attendRoles, ...(option?.staffRoles ?? [])])];
  return roles.length > 0 && Boolean(member?.roles?.cache?.hasAny(...roles));
}

async function loadContext(interaction, panelId) {
  const { guild, channel, user, member } = interaction;
  if (!channel?.isThread?.()) return null;

  const record = await findRecord(channel.id);
  if (!record) return null;

  const panel = (await getPanel(panelId ?? record.panelId)) ?? fallbackPanel(guild.id);
  const option = getOption(panel, record.optionKey);
  const staff = isStaffMember(member, panel, option);
  const author = user.id === record.userId;

  return { guild, thread: channel, record, panel, option, staff, author, user };
}

// Ações do menu liberadas para quem clicou.
// Mencionar / adicionar / remover: só a staff. Criar call: staff e autor (se o painel permitir).
function availableActions(ctx) {
  const s = ctx.panel.staff;
  const list = [];
  if (ctx.staff) {
    for (const key of ["mention", "add", "remove"]) if (s[OPTION_TOGGLES[key]]) list.push(key);
  }
  if (s[OPTION_TOGGLES.call] && (ctx.staff || (ctx.author && s.callAuthor))) list.push("call");
  return list;
}

function replyNotice(interaction, panel, content) {
  return interaction.reply({
    components: buildStaffNotice(panel, content),
    flags: V2 | EPHEMERAL,
  });
}

// Responde com a tela nova. Se o trabalho demorar, confirma a interação antes de estourar os 3s do Discord.
async function respondWith(interaction, work) {
  let acked = false;
  const timer = setTimeout(() => {
    acked = true;
    interaction.deferUpdate().catch(() => {});
  }, 2200);

  try {
    const components = await work();
    clearTimeout(timer);
    if (acked) return interaction.editReply({ components });
    return interaction.update({ components });
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

// Resposta PRIVADA (efêmera) a um clique no menu de três pontos. A interação vem da mensagem pública do ticket,
// então aqui nunca se usa update (editaria a mensagem do ticket): sempre reply / editReply.
async function replyWith(interaction, work) {
  let acked = false;
  const timer = setTimeout(() => {
    acked = true;
    interaction.deferReply({ flags: EPHEMERAL }).catch(() => {});
  }, 2200);

  try {
    const components = await work();
    clearTimeout(timer);
    if (acked) return interaction.editReply({ components, flags: V2 });
    return interaction.reply({ components, flags: V2 | EPHEMERAL });
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

const mentionList = (ids) => ids.map((id) => `<@${id}>`).join(", ");

// ─── menu de três pontos (e botão antigo "Painel staff") ─────────────────────

// tstaff_act:<painel>:<ação>  -> item do menu de três pontos (chega como clique de botão: veja events/overflowMenuCompat.js)
// tstaff_open:<painel>        -> botão antigo de mensagens já enviadas
async function handleTicketStaffButton(interaction) {
  const [action, panelId, choice] = interaction.customId.split(":");
  const ctx = await loadContext(interaction, panelId);

  if (!ctx) {
    return interaction.reply({
      content: "Este painel só funciona dentro de um ticket.",
      flags: EPHEMERAL,
    });
  }

  const { panel } = ctx;
  const actions = panel.staff.enabled ? availableActions(ctx) : [];

  if (!actions.length) {
    return replyNotice(interaction, panel, ctx.staff || ctx.author ? panel.staff.noActions : panel.staff.noPermission);
  }

  // Botão antigo: mostra as ações em botões (efêmero)
  if (action === "tstaff_open") {
    return interaction.reply({ components: buildStaffLegacyMenu(panel, actions), flags: V2 | EPHEMERAL });
  }
  if (action !== "tstaff_act") return;

  if (!actions.includes(choice)) return replyNotice(interaction, panel, panel.staff.noPermission);

  if (choice === "mention") {
    if (panel.staff.askMessage) return interaction.showModal(buildMentionModal(panel));
    return replyWith(interaction, () => doMention(ctx, null));
  }
  if (choice === "add") return interaction.reply({ components: buildStaffAddPicker(panel), flags: V2 | EPHEMERAL });
  if (choice === "remove") return replyWith(interaction, () => showRemovePicker(ctx));
  if (choice === "call") return replyWith(interaction, () => doCall(ctx));
}

// ─── seletores ────────────────────────────────────────────────────────────────

async function handleTicketStaffSelect(interaction) {
  const [action, panelId] = interaction.customId.split(":");
  const ctx = await loadContext(interaction, panelId);
  if (!ctx) {
    return interaction.reply({ content: "Este painel só funciona dentro de um ticket.", flags: EPHEMERAL });
  }

  const { panel } = ctx;
  const allowed = new Set(availableActions(ctx));

  // Pessoas escolhidas para adicionar
  if (action === "tstaff_add") {
    if (!allowed.has("add")) return interaction.update({ components: buildStaffNotice(panel, panel.staff.noPermission) });
    const users = [...interaction.users.values()];
    return respondWith(interaction, () => doAdd(ctx, users));
  }

  // Pessoas escolhidas para remover
  if (action === "tstaff_rem") {
    if (!allowed.has("remove")) return interaction.update({ components: buildStaffNotice(panel, panel.staff.noPermission) });
    return respondWith(interaction, () => doRemove(ctx, interaction.values));
  }
}

// ─── modal do recado ──────────────────────────────────────────────────────────

function buildMentionModal(panel) {
  const s = panel.staff;
  return modal(
    `tstaff_modal:mention:${panel.id}`,
    s.mentionModalTitle.slice(0, 45),
    textLabel({
      id: "message",
      label: s.mentionModalLabel,
      style: TextInputStyle.Paragraph,
      max: 500,
      required: false,
      placeholder: s.mentionModalPlaceholder,
    })
  );
}

async function handleTicketStaffModal(interaction) {
  const [, kind, panelId] = interaction.customId.split(":");
  if (kind !== "mention") return;

  const ctx = await loadContext(interaction, panelId);
  if (!ctx) {
    return interaction.reply({ content: "Este painel só funciona dentro de um ticket.", flags: EPHEMERAL });
  }
  if (!availableActions(ctx).includes("mention")) {
    return replyNotice(interaction, ctx.panel, ctx.panel.staff.noPermission);
  }

  const message = interaction.fields.getTextInputValue("message");

  // O modal abre a partir da mensagem pública do ticket: o resultado é uma resposta privada nova
  return replyWith(interaction, () => doMention(ctx, message));
}

// ─── ações ────────────────────────────────────────────────────────────────────

async function doMention(ctx, message) {
  const { panel, thread, record, guild, user } = ctx;
  try {
    await thread.send({
      ...buildStaffMentionPayload({
        panel,
        authorId: record.userId,
        staffId: user.id,
        message,
        guildName: guild.name,
      }),
      allowedMentions: { users: [record.userId] }, // só o autor é pingado
    });
  } catch (err) {
    console.error("[TICKET STAFF] Erro ao mencionar o autor:", err?.message ?? err);
    return buildStaffNotice(panel, panel.staff.actionError);
  }
  return buildStaffNotice(panel, panel.staff.mentionDone);
}

async function doAdd(ctx, users) {
  const { panel, thread, record, user } = ctx;
  const s = panel.staff;

  const current = await thread.members.fetch().catch(() => null);
  const inThread = new Set(current ? [...current.keys()] : []);

  const added = [];
  const skipped = [];
  let failed = 0;

  for (const target of users) {
    if (target.bot || target.id === record.userId || inThread.has(target.id)) {
      skipped.push(target.id);
      continue;
    }
    try {
      await thread.members.add(target.id);
      added.push(target.id);
    } catch (err) {
      failed++;
      skipped.push(target.id);
      console.error(`[TICKET STAFF] Não consegui adicionar ${target.id}:`, err?.message ?? err);
    }
  }

  if (added.length) {
    await addMembers(thread.id, added).catch(() => {});
    await grantCallAccess(ctx, added);
  }

  if (!added.length && failed) return buildStaffNotice(panel, s.actionError);

  const parts = [];
  if (added.length) parts.push(applyVars(s.addDone, { users: mentionList(added), staff: `<@${user.id}>` }));
  if (skipped.length) parts.push(applyVars(s.addSkipped, { users: mentionList(skipped) }));
  return buildStaffNotice(panel, parts.filter((p) => p.trim()).join("\n") || "Pronto.");
}

// Quem foi adicionado pelo Painel staff e ainda está no ticket
async function listRemovable(ctx) {
  const { thread, record, guild } = ctx;
  const saved = record.addedMembers ?? [];
  if (!saved.length) return [];

  const current = await thread.members.fetch().catch(() => null);
  const stillIn = current ? saved.filter((id) => current.has(id)) : saved;

  // Quem já saiu do tópico deixa de contar como "adicionado"
  const gone = saved.filter((id) => !stillIn.includes(id));
  if (gone.length) await removeMembers(thread.id, gone).catch(() => {});

  const members = await Promise.all(
    stillIn.map(async (id) => {
      const member = guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
      return { id, label: member?.displayName ?? member?.user?.username ?? `Usuário ${id}` };
    })
  );
  return members;
}

async function showRemovePicker(ctx) {
  const { panel } = ctx;
  const members = await listRemovable(ctx);
  if (!members.length) return buildStaffNotice(panel, panel.staff.removeEmpty);
  return buildStaffRemovePicker(panel, members);
}

async function doRemove(ctx, ids) {
  const { panel, thread, user } = ctx;
  const s = panel.staff;

  // Só quem foi adicionado pelo Painel staff pode ser removido por aqui
  const allowedIds = new Set(ctx.record.addedMembers ?? []);
  const targets = ids.filter((id) => allowedIds.has(id));

  const removed = [];
  for (const id of targets) {
    try {
      await thread.members.remove(id);
      removed.push(id);
    } catch (err) {
      console.error(`[TICKET STAFF] Não consegui remover ${id}:`, err?.message ?? err);
    }
  }

  if (removed.length) {
    await removeMembers(thread.id, removed).catch(() => {});
    await revokeCallAccess(ctx, removed);
  }

  if (!removed.length) return buildStaffNotice(panel, s.actionError);
  return buildStaffNotice(panel, applyVars(s.removeDone, { users: mentionList(removed), staff: `<@${user.id}>` }));
}

// ─── call ─────────────────────────────────────────────────────────────────────

async function fetchCall(ctx) {
  const id = ctx.record.callChannelId;
  if (!id) return null;
  const channel = await ctx.guild.channels.fetch(id).catch(() => null);
  return channel?.type === ChannelType.GuildVoice ? channel : null;
}

// Pessoas adicionadas depois da call criada também entram nela
async function grantCallAccess(ctx, ids) {
  if (!ctx.panel.staff.callPrivate) return;
  const channel = await fetchCall(ctx);
  if (!channel) return;
  for (const id of ids) {
    await channel.permissionOverwrites
      .edit(id, { ViewChannel: true, Connect: true, Speak: true, Stream: true, UseVAD: true })
      .catch(() => {});
  }
}

async function revokeCallAccess(ctx, ids) {
  const channel = await fetchCall(ctx);
  if (!channel) return;
  for (const id of ids) await channel.permissionOverwrites.delete(id).catch(() => {});
}

// Permissões da call privada: ninguém entra, exceto o autor, a equipe e quem está no ticket
async function buildCallOverwrites(ctx) {
  const { guild, thread, record, panel, option, user } = ctx;

  const memberIds = new Set([record.userId, user.id, ...(record.addedMembers ?? [])]);
  if (record.claimedBy) memberIds.add(record.claimedBy);
  const inThread = await thread.members.fetch().catch(() => null);
  if (inThread) for (const id of inThread.keys()) memberIds.add(id);
  memberIds.delete(guild.members.me.id);

  // Só entram os que ainda estão no servidor e não são bots (bots não são "pessoas do ticket")
  const checked = await Promise.all(
    [...memberIds].map(async (id) => {
      const member = guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
      return member && !member.user.bot ? id : null;
    })
  );

  const roleIds = [...new Set([...panel.attendRoles, ...(option?.staffRoles ?? [])])].filter((id) =>
    guild.roles.cache.has(id)
  );

  return [
    { id: guild.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] },
    {
      id: guild.members.me.id,
      allow: [...CALL_ALLOW, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers],
    },
    ...roleIds.map((id) => ({ id, allow: CALL_ALLOW })),
    ...checked.filter(Boolean).map((id) => ({ id, allow: CALL_ALLOW })),
  ];
}

async function doCall(ctx) {
  const { panel, thread, record, guild, user } = ctx;
  const s = panel.staff;

  const callVars = (channel) => ({
    call: `<#${channel.id}>`,
    ticket: thread.name,
    staff: `<@${user.id}>`,
    user: `<@${record.userId}>`,
    server: guild.name,
  });
  const urlOf = (channel) => `https://discord.com/channels/${guild.id}/${channel.id}`;

  const existing = await fetchCall(ctx);
  if (existing) return buildStaffCallResult(panel, applyVars(s.callExists, callVars(existing)), urlOf(existing));

  if (creatingCalls.has(thread.id)) return buildStaffNotice(panel, s.callError);
  creatingCalls.add(thread.id);

  try {
    const author = await guild.members.fetch(record.userId).catch(() => null);
    const name =
      applyVars(s.callNameTemplate, {
        ticket: thread.name,
        username: author?.user?.username ?? "",
        number: record.number ?? "",
      })
        .trim()
        .slice(0, 100) || thread.name.slice(0, 100);

    // Categoria: a escolhida no /menu ou a mesma do canal onde o ticket foi aberto
    let parentId = thread.parent?.parentId ?? null;
    if (s.callCategoryId) {
      const chosen = await guild.channels.fetch(s.callCategoryId).catch(() => null);
      if (chosen?.type === ChannelType.GuildCategory) parentId = chosen.id;
    }

    const channel = await guild.channels.create({
      name,
      type: ChannelType.GuildVoice,
      parent: parentId,
      permissionOverwrites: s.callPrivate ? await buildCallOverwrites(ctx) : [],
      reason: `Call do ticket ${thread.name}, criada por ${user.tag}`,
    });
    await setCall(thread.id, channel.id).catch(() => {});

    // Aviso público no ticket (opcional)
    const announce = buildStaffCallAnnounce(panel, callVars(channel));
    if (announce) {
      await thread
        .send({ components: announce, flags: V2, allowedMentions: { parse: [] } })
        .catch((err) => console.error("[TICKET STAFF] Erro ao avisar da call:", err?.message ?? err));
    }

    return buildStaffCallResult(panel, applyVars(s.callCreated, callVars(channel)), urlOf(channel));
  } catch (err) {
    console.error("[TICKET STAFF] Erro ao criar a call:", err?.message ?? err);
    return buildStaffNotice(panel, s.callError);
  } finally {
    creatingCalls.delete(thread.id);
  }
}

module.exports = { handleTicketStaffButton, handleTicketStaffSelect, handleTicketStaffModal };
