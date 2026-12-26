const {
  ComponentType,
  MessageFlags,
  PermissionFlagsBits,
  TextInputStyle,
} = require("discord.js");
const Post = require("../database/models/Post");
const PostPending = require("../database/models/PostPending");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const {
  KEYS,
  STYLES,
  POSITIONS,
  MAX_FEEDS,
  getPostConfig,
  updatePostConfig,
  resetPostConfig,
  getFeed,
  createFeed,
  updateFeed,
  deleteFeed,
} = require("../utils/post/store");
const { publishPost } = require("../utils/post/publish");
const { parseEmojiInput } = require("../utils/post/emojis");
const { textLabel, selectLabel, roleSelectLabel, modal } = require("../ui/modalHelpers");
const {
  buildFeedsPanel,
  buildFeedPanel,
  buildFeedDeleteConfirm,
  buildPostButtonPanel,
  buildPostComponents,
  buildApprovalResult,
  buildInteractionsView,
  buildPostMissing,
  paginate,
} = require("../ui/posts");
const { canConfigureSystem } = require("../utils/access");

const EPHEMERAL = MessageFlags.Ephemeral;
const V2 = MessageFlags.IsComponentsV2;
const MAX_COMMENTS = 500;

// ======================= Configuração (Comunidade → Redes sociais) =======================

async function guard(interaction) {
  const member = interaction.member;
  const allowed = await canConfigureSystem(member, "posts");
  if (allowed) return true;

  await interaction.reply({
    content: "Você não tem permissão para configurar o sistema de posts.",
    flags: EPHEMERAL,
  });
  return false;
}

// Lista de feeds (tela inicial)
async function listPanel(guild) {
  return buildFeedsPanel(guild, await getPostConfig(guild.id), MAX_FEEDS);
}

// Painel de um feed (se ele não existir mais, volta para a lista)
async function feedPanel(guild, feedId) {
  const feed = getFeed(await getPostConfig(guild.id), feedId);
  if (!feed) return listPanel(guild);
  return buildFeedPanel(guild, feed);
}

async function buttonPanel(guild, key) {
  return buildPostButtonPanel(await getPostConfig(guild.id), key);
}

// Responde com a tela: atualiza a mensagem (botão/select/modal vindo dela) ou abre uma nova
async function show(interaction, components) {
  if (interaction.isFromMessage?.() || interaction.isMessageComponent?.()) {
    return interaction.update({ components });
  }
  return interaction.reply({ components, flags: V2 | EPHEMERAL });
}

const BUTTON_TITLES = {
  like: "Curtir",
  comment: "Comentar",
  view: "Ver comentários/curtidas",
  delete: "Excluir",
};

async function openPostsPanel(interaction) {
  if (!(await guard(interaction))) return;
  return interaction.update({ components: await listPanel(interaction.guild) });
}

const FEED_PERMS = [
  [PermissionFlagsBits.ViewChannel, "Ver canal"],
  [PermissionFlagsBits.SendMessages, "Enviar mensagens"],
  [PermissionFlagsBits.ManageWebhooks, "Gerenciar webhooks"],
  [PermissionFlagsBits.ManageMessages, "Gerenciar mensagens"],
  [PermissionFlagsBits.AttachFiles, "Anexar arquivos"],
];
const MOD_PERMS = [
  [PermissionFlagsBits.ViewChannel, "Ver canal"],
  [PermissionFlagsBits.SendMessages, "Enviar mensagens"],
  [PermissionFlagsBits.AttachFiles, "Anexar arquivos"],
];

function missingPerms(guild, channel, list) {
  const perms = channel?.permissionsFor(guild.members.me);
  return list.filter(([flag]) => !perms?.has(flag)).map(([, name]) => name);
}

const createModal = () =>
  modal(
    "pcfg_modal:create",
    "Criar feed",
    textLabel({
      id: "name",
      label: "Nome do feed",
      max: 40,
      required: true,
      placeholder: "Ex.: Feed principal",
    })
  );

const renameModal = (feed) =>
  modal(
    `pcfg_modal:rename:${feed.id}`,
    "Renomear feed",
    textLabel({ id: "name", label: "Nome do feed", max: 40, required: true, value: feed.name })
  );

function rulesModal(guild, feed) {
  return modal(
    `pcfg_modal:rules:${feed.id}`,
    "Regras do feed",
    selectLabel({
      id: "acts",
      label: "Ativações",
      description: "Marque o que quiser ligar.",
      options: [
        {
          label: "Aprovação 2FA (exige canal de moderação)",
          value: "approval",
          default: feed.approval,
        },
      ],
      min: 0,
      max: 1,
      required: false,
    }),
    selectLabel({
      id: "tpl",
      label: "Modelo da publicação",
      options: [
        { label: "Container", description: "Modelo atual em card", value: "container", default: feed.template !== "text" },
        {
          label: "Texto",
          description: "Mensagem sem container, com mídia, separador e botões",
          value: "text",
          default: feed.template === "text",
        },
      ],
      required: true,
    }),
    roleSelectLabel({
      id: "roles",
      label: "Cargos de moderação",
      description: "Podem apagar posts de outros membros (além do autor e admins).",
      guild,
      defaults: feed.modRoleIds,
      placeholder: "Faça uma seleção",
    })
  );
}

function cdelModal(cfg) {
  return modal(
    "pcfg_modal:cdel",
    "Menu de remover comentário",
    textLabel({
      id: "placeholder",
      label: "Texto do menu",
      description: "Texto que aparece no menu fechado. Vazio = padrão.",
      max: 100,
      required: false,
      value: cfg.commentDelete.placeholder ?? undefined,
      placeholder: "Remover meu comentário",
    }),
    textLabel({
      id: "text",
      label: "Texto acima do menu",
      description: "Aviso que aparece em cima do menu. Vazio = padrão.",
      max: 200,
      required: false,
      value: cfg.commentDelete.text ?? undefined,
      placeholder: "Só você vê este menu, porque você comentou neste post.",
    }),
    textLabel({
      id: "emoji",
      label: "Emoji das opções",
      description: "Emoji normal ou personalizado. Vazio = sem emoji.",
      max: 60,
      required: false,
      value: cfg.commentDelete.emoji ?? undefined,
      placeholder: "Ex.: <:nome:123456789012345678>",
    })
  );
}

async function handlePostsConfigSelect(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;
  const [action, key] = interaction.customId.split(":");

  // Lista: escolheu um feed
  if (action === "pcfg_feed") {
    return interaction.update({ components: await feedPanel(guild, interaction.values[0]) });
  }

  // Aparência (vale para todos os feeds)
  if (action === "pcfg_look") {
    const value = interaction.values[0];
    const cfg = await getPostConfig(guild.id);
    if (value === "row") {
      await updatePostConfig(guild.id, { rowPosition: cfg.rowPosition === "above" ? "below" : "above" });
    } else if (value === "cdel_toggle") {
      await updatePostConfig(guild.id, { "commentDelete.enabled": !cfg.commentDelete.enabled });
    } else if (value === "cdel_edit") {
      return interaction.showModal(cdelModal(cfg));
    }
    return interaction.update({ components: await listPanel(guild) });
  }

  // Escolheu qual botão editar
  if (action === "pcfg_pick") {
    const picked = interaction.values[0];
    if (!KEYS.includes(picked)) return;
    return interaction.update({ components: await buttonPanel(guild, picked) });
  }

  // Painel do feed: seletor de cima
  if (action === "pcfg_fnav") {
    if (interaction.values[0] === "list") return interaction.update({ components: await listPanel(guild) });
    return interaction.update({ components: await feedPanel(guild, key) });
  }

  // Painel do feed: canal do feed (esvaziar a seleção remove o canal)
  if (action === "pcfg_fchan") {
    const cfg = await getPostConfig(guild.id);
    const feed = getFeed(cfg, key);
    if (!feed) return interaction.update({ components: await listPanel(guild) });

    if (!interaction.values.length) {
      await updateFeed(guild.id, key, { channelId: null, enabled: false });
      return interaction.update({ components: await feedPanel(guild, key) });
    }

    const channel = guild.channels.cache.get(interaction.values[0]);
    const taken = cfg.feeds.find((item) => item.id !== key && item.channelId === channel?.id);
    if (taken) {
      return interaction.reply({
        content: `Esse canal já é o destino do feed **${taken.name}**. Cada feed precisa de um canal próprio.`,
        flags: EPHEMERAL,
      });
    }
    const missing = missingPerms(guild, channel, FEED_PERMS);
    if (missing.length) {
      return interaction.reply({
        content: `Eu preciso das seguintes permissões nesse canal: **${missing.join(", ")}**. Ajuste e tente de novo.`,
        flags: EPHEMERAL,
      });
    }
    await updateFeed(guild.id, key, { channelId: channel.id });
    return interaction.update({ components: await feedPanel(guild, key) });
  }

  // Painel do feed: canal de moderação
  if (action === "pcfg_fmod") {
    if (!interaction.values.length) {
      await updateFeed(guild.id, key, { moderationChannelId: null, approval: false });
      return interaction.update({ components: await feedPanel(guild, key) });
    }
    const channel = guild.channels.cache.get(interaction.values[0]);
    const missing = missingPerms(guild, channel, MOD_PERMS);
    if (missing.length) {
      return interaction.reply({
        content: `Eu preciso das seguintes permissões no canal de moderação: **${missing.join(", ")}**.`,
        flags: EPHEMERAL,
      });
    }
    await updateFeed(guild.id, key, { moderationChannelId: channel.id });
    return interaction.update({ components: await feedPanel(guild, key) });
  }

  // Painel do feed: "Gerenciar este feed..."
  if (action === "pcfg_fmanage") {
    const feed = getFeed(await getPostConfig(guild.id), key);
    if (!feed) return interaction.update({ components: await listPanel(guild) });
    const value = interaction.values[0];
    if (value === "rules") return interaction.showModal(rulesModal(guild, feed));
    if (value === "rename") return interaction.showModal(renameModal(feed));
    if (value === "delete") return interaction.update({ components: buildFeedDeleteConfirm(feed) });
    return;
  }

  if (!KEYS.includes(key)) return;
  const value = interaction.values[0];

  // Cor (cinza = sem cor)
  if (action === "pcfg_color") {
    if (!STYLES.includes(value)) return;
    await updatePostConfig(guild.id, { [`buttons.${key}.style`]: value });
    return interaction.update({ components: await buttonPanel(guild, key) });
  }

  // Posição: topo (só um botão) ou rodapé
  if (action === "pcfg_pos") {
    if (!POSITIONS.includes(value)) return;
    const cfg = await getPostConfig(guild.id);
    const patch = { [`buttons.${key}.position`]: value };
    if (value === "top") {
      for (const other of KEYS) {
        if (other !== key && cfg.buttons[other].position === "top") {
          patch[`buttons.${other}.position`] = "bottom";
        }
      }
    }
    await updatePostConfig(guild.id, patch);
    return interaction.update({ components: await buttonPanel(guild, key) });
  }
}

async function handlePostsConfigButton(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;
  const [action, key] = interaction.customId.split(":");

  switch (action) {
    case "pcfg_lookreset": {
      await resetPostConfig(guild.id, ["buttons", "order", "rowPosition", "commentDelete"]);
      return interaction.update({ components: await listPanel(guild) });
    }
    case "pcfg_create": {
      const cfg = await getPostConfig(guild.id);
      if (cfg.feeds.length >= MAX_FEEDS) {
        return interaction.reply({ content: `O limite é de ${MAX_FEEDS} feeds por servidor.`, flags: EPHEMERAL });
      }
      return interaction.showModal(createModal());
    }

    case "pcfg_list":
    case "pcfg_back":
    case "pcfg_refresh": {
      return interaction.update({ components: await listPanel(guild) });
    }

    case "pcfg_frefresh": {
      return interaction.update({ components: await feedPanel(guild, key) });
    }

    case "pcfg_ftoggle": {
      const feed = getFeed(await getPostConfig(guild.id), key);
      if (feed?.channelId) await updateFeed(guild.id, key, { enabled: !feed.enabled });
      return interaction.update({ components: await feedPanel(guild, key) });
    }

    case "pcfg_frules": {
      const feed = getFeed(await getPostConfig(guild.id), key);
      if (!feed) return interaction.update({ components: await listPanel(guild) });
      return interaction.showModal(rulesModal(guild, feed));
    }

    case "pcfg_fdel_yes": {
      await deleteFeed(guild.id, key);
      return interaction.update({ components: await listPanel(guild) });
    }
    case "pcfg_fdel_no": {
      return interaction.update({ components: await feedPanel(guild, key) });
    }

    case "pcfg_emoji": {
      if (!KEYS.includes(key)) return;
      const cfg = await getPostConfig(guild.id);
      return interaction.showModal(
        modal(
          `pcfg_modal:emoji:${key}`,
          `Emoji: ${BUTTON_TITLES[key]}`,
          textLabel({
            id: "emoji",
            label: "Emoji do botão",
            description: "Emoji normal ou personalizado (copie com \\:nome: no chat). Vazio = padrão.",
            max: 60,
            required: false,
            value: cfg.buttons[key].emoji ?? undefined,
            placeholder: "Ex.: <:nome:123456789012345678>",
          })
        )
      );
    }

    // Move o botão uma casa na linha do rodapé
    case "pcfg_left":
    case "pcfg_right": {
      if (!KEYS.includes(key)) return;
      const cfg = await getPostConfig(guild.id);
      const order = [...cfg.order];
      const bottom = order.filter((k) => cfg.buttons[k].position === "bottom");
      const at = bottom.indexOf(key);
      const target = bottom[at + (action === "pcfg_left" ? -1 : 1)];
      if (at !== -1 && target) {
        const a = order.indexOf(key);
        const b = order.indexOf(target);
        [order[a], order[b]] = [order[b], order[a]];
        await updatePostConfig(guild.id, { order });
      }
      return interaction.update({ components: await buttonPanel(guild, key) });
    }

    // Restaura emoji, cor e posição de um botão
    case "pcfg_resetbtn": {
      if (!KEYS.includes(key)) return;
      await resetPostConfig(guild.id, [`buttons.${key}`]);
      return interaction.update({ components: await buttonPanel(guild, key) });
    }

    default:
      return;
  }
}

// Modais: criar / renomear / regras do feed, menu de comentário e emoji do botão
async function handlePostsConfigModal(interaction) {
  if (!(await guard(interaction))) return;
  const { guild } = interaction;
  const [, field, key] = interaction.customId.split(":");

  if (field === "create") {
    const name = interaction.fields.getTextInputValue("name").trim().slice(0, 40);
    if (!name) return interaction.reply({ content: "Dê um nome ao feed.", flags: EPHEMERAL });
    const feed = await createFeed(guild.id, name);
    if (!feed) {
      return interaction.reply({ content: `O limite é de ${MAX_FEEDS} feeds por servidor.`, flags: EPHEMERAL });
    }
    return show(interaction, await feedPanel(guild, feed.id));
  }

  if (field === "rename") {
    const name = interaction.fields.getTextInputValue("name").trim().slice(0, 40);
    if (!name) return interaction.reply({ content: "Dê um nome ao feed.", flags: EPHEMERAL });
    await updateFeed(guild.id, key, { name });
    return show(interaction, await feedPanel(guild, key));
  }

  if (field === "rules") {
    const feed = getFeed(await getPostConfig(guild.id), key);
    if (!feed) return show(interaction, await listPanel(guild));

    const acts = interaction.fields.getStringSelectValues("acts") ?? [];
    const template = interaction.fields.getStringSelectValues("tpl")?.[0] === "text" ? "text" : "container";

    let roleIds = [];
    try {
      const roles = interaction.fields.getSelectedRoles?.("roles", false);
      if (roles?.size) roleIds = [...roles.keys()];
    } catch {
      try {
        roleIds = (interaction.fields.getStringSelectValues("roles") ?? []).filter((id) => id !== "none");
      } catch {}
    }

    const approval = acts.includes("approval");
    if (approval && !feed.moderationChannelId) {
      return interaction.reply({
        content: "Para ligar a aprovação, escolha antes um **canal de moderação** no painel do feed.",
        flags: EPHEMERAL,
      });
    }
    await updateFeed(guild.id, key, { approval, template, modRoleIds: roleIds });
    return show(interaction, await feedPanel(guild, key));
  }

  // Personalização do menu de remover comentário
  if (field === "cdel") {
    const placeholder = interaction.fields.getTextInputValue("placeholder").trim().slice(0, 100);
    const aboveText = interaction.fields.getTextInputValue("text").trim().slice(0, 200);
    const rawEmoji = interaction.fields.getTextInputValue("emoji").trim();
    let emoji = null;
    if (rawEmoji) {
      const parsed = await parseEmojiInput(rawEmoji, interaction.client);
      if (!parsed.ok) {
        return interaction.reply({ content: parsed.error, flags: EPHEMERAL });
      }
      emoji = parsed.value;
    }
    await updatePostConfig(guild.id, {
      "commentDelete.placeholder": placeholder || null,
      "commentDelete.text": aboveText || null,
      "commentDelete.emoji": emoji,
    });
    return show(interaction, await listPanel(guild));
  }

  if (field !== "emoji" || !KEYS.includes(key)) return;

  const raw = interaction.fields.getTextInputValue("emoji").trim();
  let value = null; // vazio = emoji padrão
  if (raw) {
    const parsed = await parseEmojiInput(raw, interaction.client);
    if (!parsed.ok) {
      return interaction.reply({ content: parsed.error, flags: EPHEMERAL });
    }
    value = parsed.value;
  }

  await updatePostConfig(guild.id, { [`buttons.${key}.emoji`]: value });
  return show(interaction, await buttonPanel(guild, key));
}

// ======================= Interações com o post =======================

// Pega as urls atuais da mídia direto da mensagem (urls do CDN sempre atualizadas)
function extractMediaUrls(message) {
  const urls = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    if (node.type === ComponentType.MediaGallery && Array.isArray(node.items)) {
      for (const item of node.items) {
        if (item?.media?.url) urls.push(item.media.url);
      }
    }
    if (Array.isArray(node.components)) walk(node.components);
  };
  walk(JSON.parse(JSON.stringify(message.components ?? [])));
  return urls;
}

async function postComponents(message, post) {
  const cfg = await getPostConfig(message.guildId);
  const urls = extractMediaUrls(message);
  const media = urls.length ? urls : post.mediaFiles.map((name) => `attachment://${name}`);
  return buildPostComponents(post, media, cfg, post.template ?? "container");
}

async function resolveAvatars(guild, ids) {
  const avatars = new Map();
  await Promise.all(
    [...new Set(ids)].map(async (id) => {
      const member = guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
      const who = member ?? (await guild.client.users.fetch(id).catch(() => null));
      if (who) avatars.set(id, who.displayAvatarURL({ extension: "png", size: 128 }));
    })
  );
  return avatars;
}

// Monta a visão de comentários ("c") ou curtidas ("l") de um post
// viewerId: quem está vendo (define se o menu de remover comentário aparece)
async function viewComponents(guild, messageId, view, page, viewerId) {
  const post = await Post.findOne({ messageId }).lean();
  if (!post) return buildPostMissing();
  const cfg = await getPostConfig(guild.id);

  const list = view === "l" ? post.likes : post.comments;
  const pg = paginate(list, page);
  const avatars = await resolveAvatars(
    guild,
    pg.items.map((item) => (view === "l" ? item : item.userId))
  );
  const own = view === "c" ? post.comments.filter((comment) => comment.userId === viewerId) : [];
  return buildInteractionsView({
    messageId,
    post,
    view,
    ...pg,
    avatars,
    own,
    deleteCfg: cfg.commentDelete,
  });
}

const notFound = (interaction) =>
  interaction.reply({ content: "Não encontrei os dados deste post.", flags: EPHEMERAL });

async function handlePostButton(interaction) {
  const [action, messageId, view, page] = interaction.customId.split(":");

  switch (action) {
    case "post_like": {
      const id = interaction.message.id;
      const current = await Post.findOne({ messageId: id }).lean();
      if (!current) return notFound(interaction);

      const userId = interaction.user.id;
      const update = current.likes.includes(userId)
        ? { $pull: { likes: userId } }
        : { $addToSet: { likes: userId } };
      const post = await Post.findOneAndUpdate({ messageId: id }, update, { returnDocument: "after" }).lean();
      return interaction.update({ components: await postComponents(interaction.message, post) });
    }

    case "post_comment": {
      return interaction.showModal(
        modal(
          `post_modal:${interaction.message.id}`,
          "Comentar no post",
          textLabel({
            id: "comment",
            label: "Seu comentário",
            style: TextInputStyle.Paragraph,
            max: 300,
            required: true,
            placeholder: "Escreva o que você achou deste post...",
          })
        )
      );
    }

    case "post_view": {
      return interaction.reply({
        components: await viewComponents(
          interaction.guild,
          interaction.message.id,
          "c",
          1,
          interaction.user.id
        ),
        flags: V2 | EPHEMERAL,
      });
    }

    case "post_switch": {
      return interaction.update({
        components: await viewComponents(interaction.guild, messageId, view, 1, interaction.user.id),
      });
    }

    case "post_nav": {
      return interaction.update({
        components: await viewComponents(
          interaction.guild,
          messageId,
          view,
          Number(page),
          interaction.user.id
        ),
      });
    }

    case "post_delete": {
      const post = await Post.findOne({ messageId: interaction.message.id }).lean();
      if (!post) return notFound(interaction);

      const cfg = await getPostConfig(interaction.guildId);
      const feed = getFeed(cfg, post.feedId) ?? cfg.feeds.find((item) => item.channelId === post.channelId);
      const member = interaction.member;
      const isMod =
        member?.permissions?.has(PermissionFlagsBits.Administrator) ||
        Boolean(feed?.modRoleIds?.some((id) => member?.roles?.cache?.has(id)));

      if (post.authorId !== interaction.user.id && !isMod) {
        return interaction.reply({
          content: "Apenas o autor, administradores e cargos de moderação podem excluir este post.",
          flags: EPHEMERAL,
        });
      }

      await interaction.deferUpdate();
      await Post.deleteOne({ messageId: post.messageId });
      await interaction.deleteReply().catch(() => interaction.message.delete().catch(() => {}));
      return;
    }

    // Aprovação no canal de moderação
    case "post_approve":
    case "post_reject": {
      const pending = await PostPending.findOne({ messageId: interaction.message.id }).lean();
      if (!pending) {
        return interaction.reply({ content: "Este post não está mais pendente.", flags: EPHEMERAL });
      }
      const cfg = await getPostConfig(interaction.guildId);
      const feed = getFeed(cfg, pending.feedId);

      const member = interaction.member;
      const allowed =
        member?.permissions?.has(PermissionFlagsBits.Administrator) ||
        member?.permissions?.has(PermissionFlagsBits.ManageMessages) ||
        Boolean(feed?.modRoleIds?.some((id) => member?.roles?.cache?.has(id)));
      if (!allowed) {
        return interaction.reply({
          content: "Só administradores e cargos de moderação do feed podem aprovar ou recusar posts.",
          flags: EPHEMERAL,
        });
      }

      await interaction.deferUpdate();
      const approved = action === "post_approve";

      if (approved) {
        const channel =
          interaction.guild.channels.cache.get(pending.channelId) ??
          (await interaction.guild.channels.fetch(pending.channelId).catch(() => null));
        if (!feed || !channel) {
          return interaction.followUp({
            content: "O feed ou o canal deste post não existe mais.",
            flags: EPHEMERAL,
          });
        }
        try {
          const files = [];
          for (const attachment of interaction.message.attachments.values()) {
            const response = await fetch(attachment.url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            files.push({ name: attachment.name, buffer: Buffer.from(await response.arrayBuffer()) });
          }
          await publishPost({
            guild: interaction.guild,
            channel,
            authorId: pending.authorId,
            content: pending.content,
            files,
            feed,
            cfg,
          });
        } catch (err) {
          console.error("[POSTS] Erro ao publicar o post aprovado:", err);
          return interaction.followUp({
            content: "Não consegui publicar o post. Confira as permissões do canal do feed.",
            flags: EPHEMERAL,
          });
        }
      }

      await PostPending.deleteOne({ messageId: pending.messageId });
      await interaction.editReply({
        components: [
          buildApprovalResult({ approved, userId: interaction.user.id, authorId: pending.authorId, feed }),
        ],
        files: [],
        attachments: [],
      });
      return;
    }

    default:
      return;
  }
}

// Modal de comentário
async function handlePostModal(interaction) {
  const messageId = interaction.customId.split(":")[1];
  const text = interaction.fields.getTextInputValue("comment").trim();

  if (!text) {
    return interaction.reply({ content: "O comentário não pode ficar vazio.", flags: EPHEMERAL });
  }

  const post = await Post.findOneAndUpdate(
    { messageId },
    {
      $push: {
        comments: {
          $each: [{ userId: interaction.user.id, text, createdAt: new Date() }],
          $slice: -MAX_COMMENTS,
        },
      },
    },
    { returnDocument: "after" }
  ).lean();

  if (!post) return notFound(interaction);

  // Atualiza o contador de comentários no post
  if (interaction.isFromMessage()) {
    await interaction.update({ components: await postComponents(interaction.message, post) });
    return interaction.followUp({ content: "Seu comentário foi enviado!", flags: EPHEMERAL });
  }
  return interaction.reply({ content: "Seu comentário foi enviado!", flags: EPHEMERAL });
}

// Atualiza o contador de comentários no post original (mensagem de webhook do bot)
async function refreshPostMessage(interaction, post) {
  const channel =
    interaction.guild.channels.cache.get(post.channelId) ??
    (await interaction.guild.channels.fetch(post.channelId).catch(() => null));
  const message = await channel?.messages.fetch(post.messageId).catch(() => null);
  if (!message?.webhookId) return;

  const webhook = await interaction.client.fetchWebhook(message.webhookId);
  await webhook.editMessage(message.id, {
    components: await postComponents(message, post),
    flags: V2,
    allowedMentions: { parse: [] },
    withComponents: true,
  });
}

// Select do post: remover o próprio comentário (menu da aba de comentários)
async function handlePostSelect(interaction) {
  const [action, messageId, page] = interaction.customId.split(":");
  if (action !== "post_delcmt") return;

  await interaction.deferUpdate();

  const cfg = await getPostConfig(interaction.guildId);
  if (!cfg.commentDelete.enabled) {
    return interaction.followUp({
      content: "A remoção de comentários está desativada neste servidor.",
      flags: EPHEMERAL,
    });
  }

  const createdAt = new Date(Number(interaction.values[0]));
  if (Number.isNaN(createdAt.getTime())) return;

  // O filtro por userId garante que ninguém remova comentário de outra pessoa
  const post = await Post.findOneAndUpdate(
    { messageId },
    { $pull: { comments: { userId: interaction.user.id, createdAt } } },
    { returnDocument: "after" }
  ).lean();
  if (!post) {
    return interaction.followUp({ content: "Não encontrei os dados deste post.", flags: EPHEMERAL });
  }

  await interaction.editReply({
    components: await viewComponents(
      interaction.guild,
      messageId,
      "c",
      Number(page),
      interaction.user.id
    ),
  });

  await refreshPostMessage(interaction, post).catch((err) =>
    console.error("[POSTS] Erro ao atualizar o contador de comentários:", err)
  );
}

module.exports = {
  openPostsPanel,
  handlePostsConfigSelect,
  handlePostsConfigButton,
  handlePostsConfigModal,
  handlePostButton,
  handlePostSelect,
  handlePostModal,
};
