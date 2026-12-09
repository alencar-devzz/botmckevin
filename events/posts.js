const { AttachmentBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const path = require("node:path");
const Post = require("../database/models/Post");
const PostPending = require("../database/models/PostPending");
const { getPostConfig } = require("../utils/post/store");
const { publishPost } = require("../utils/post/publish");
const { buildApprovalContainer } = require("../ui/posts");

const MAX_MEDIA = 10; // limite de itens de uma galeria
const MEDIA_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|mp4|mov|webm|mkv|m4v)$/i;

function isMedia(attachment) {
  const type = attachment.contentType ?? "";
  if (type.startsWith("image/") || type.startsWith("video/")) return true;
  return MEDIA_EXT.test(attachment.name ?? "");
}

// Manda o post para o canal de moderação, com Aprovar / Recusar
async function sendForApproval({ guild, message, feed, files }) {
  const modChannel =
    guild.channels.cache.get(feed.moderationChannelId) ??
    (await guild.channels.fetch(feed.moderationChannelId).catch(() => null));
  if (!modChannel?.isTextBased()) throw new Error("Canal de moderação indisponível");

  const names = [];
  const attachments = files.map((file, index) => {
    const name = `pending_${message.id}_${index}${path.extname(file.name ?? "") || ""}`;
    names.push(name);
    return new AttachmentBuilder(file.buffer, { name });
  });

  const sent = await modChannel.send({
    components: [
      buildApprovalContainer({
        feed,
        authorId: message.author.id,
        channelId: message.channelId,
        content: message.content ?? "",
        mediaUrls: names.map((name) => `attachment://${name}`),
      }),
    ],
    files: attachments,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  await PostPending.create({
    guildId: guild.id,
    feedId: feed.id,
    messageId: sent.id,
    channelId: message.channelId,
    authorId: message.author.id,
    content: message.content ?? "",
  });
}

async function handlePostMessage(message) {
  if (!message.guild || message.author.bot || message.webhookId || message.system) return;

  const cfg = await getPostConfig(message.guild.id);
  const feed = cfg.feeds.find((item) => item.enabled && item.channelId === message.channelId);
  if (!feed) return;

  const media = [...message.attachments.values()].filter(isMedia).slice(0, MAX_MEDIA);
  if (!media.length) return; // mensagem sem foto/vídeo: segue normal

  const { guild, channel } = message;
  const perms = channel.permissionsFor(guild.members.me);
  const needed = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ManageWebhooks,
    PermissionFlagsBits.ManageMessages,
    PermissionFlagsBits.AttachFiles,
  ];
  if (!perms?.has(needed)) {
    console.warn(
      `[POSTS] Sem permissões em #${channel.name} (preciso de Gerenciar Webhooks, Gerenciar Mensagens e Anexar Arquivos).`
    );
    return;
  }

  try {
    // Baixa a mídia: a mensagem original será apagada, então o arquivo é reenviado junto do post
    const files = [];
    for (const attachment of media) {
      const response = await fetch(attachment.url);
      if (!response.ok) throw new Error(`Falha ao baixar o anexo (HTTP ${response.status})`);
      files.push({ name: attachment.name, buffer: Buffer.from(await response.arrayBuffer()) });
    }

    if (feed.approval && feed.moderationChannelId) {
      await sendForApproval({ guild, message, feed, files });
    } else {
      await publishPost({
        guild,
        channel,
        authorId: message.author.id,
        content: message.content ?? "",
        files,
        feed,
        cfg,
      });
    }

    await message.delete().catch(() => {});
  } catch (err) {
    // Em caso de erro a mensagem original NÃO é apagada
    console.error("[POSTS] Erro ao criar o post:", err);
  }
}

module.exports = [
  {
    name: "messageCreate",
    async execute(message) {
      try {
        await handlePostMessage(message);
      } catch (err) {
        console.error("[POSTS] Erro:", err);
      }
    },
  },
  {
    // Se o post for apagado (pelo autor ou por um moderador), remove os dados dele
    name: "messageDelete",
    async execute(message) {
      if (!message.guildId) return;
      await Post.deleteOne({ messageId: message.id }).catch(() => {});
      await PostPending.deleteOne({ messageId: message.id }).catch(() => {});
    },
  },
];
