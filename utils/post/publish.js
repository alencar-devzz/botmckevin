const path = require("node:path");
const { AttachmentBuilder, MessageFlags } = require("discord.js");
const Post = require("../../database/models/Post");
const { buildPostComponents } = require("../../ui/posts");

const WEBHOOK_NAME = "Posts";
const webhookCache = new Map(); // channelId -> Webhook

// Webhooks não aceitam "clyde" nem "discord" no nome
function safeName(name) {
  const clean = String(name ?? "")
    .replace(/clyde|discord/gi, (m) => `${m[0]}\u200b${m.slice(1)}`)
    .trim()
    .slice(0, 80);
  return clean || "Usuário";
}

// Reaproveita o webhook criado pelo próprio bot (só webhooks do bot aceitam botões)
async function getPostWebhook(channel, force = false) {
  if (!force && webhookCache.has(channel.id)) return webhookCache.get(channel.id);

  const botId = channel.client.user.id;
  const hooks = await channel.fetchWebhooks();
  let hook = hooks.find((h) => (h.owner?.id === botId || h.applicationId === botId) && h.name === WEBHOOK_NAME);
  if (!hook) {
    hook = await channel.createWebhook({ name: WEBHOOK_NAME, reason: "Sistema de Posts e Instagram" });
  }
  webhookCache.set(channel.id, hook);
  return hook;
}

async function sendPost(channel, payload) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const webhook = await getPostWebhook(channel, attempt > 0);
    try {
      return await webhook.send(payload);
    } catch (err) {
      if (err.code === 10015 && attempt === 0) {
        webhookCache.delete(channel.id);
        continue;
      }
      if (err.code === 50035 && payload.username !== "Usuário") {
        payload = { ...payload, username: "Usuário" };
        continue;
      }
      throw err;
    }
  }
}

// Publica o post no canal do feed. files = [{ name, buffer }]
async function publishPost({ guild, channel, authorId, content, files, feed, cfg }) {
  const names = [];
  const attachments = files.map((file, index) => {
    const extension = path.extname(file.name ?? "") || "";
    const name = `post_${Date.now()}_${index}${extension}`;
    names.push(name);
    return new AttachmentBuilder(file.buffer, { name });
  });

  const member = await guild.members.fetch(authorId).catch(() => null);
  const user = member?.user ?? (await guild.client.users.fetch(authorId).catch(() => null));
  const displayName = member?.displayName ?? user?.username ?? "Usuário";
  const avatarURL = (member ?? user)?.displayAvatarURL({ extension: "png", size: 256 });

  const draft = { authorId, content: content ?? "", likes: [], comments: [] };
  const components = buildPostComponents(
    draft,
    names.map((name) => `attachment://${name}`),
    cfg,
    feed.template
  );

  const sent = await sendPost(channel, {
    username: safeName(displayName),
    avatarURL,
    components,
    files: attachments,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
    withComponents: true,
  });

  await Post.create({
    guildId: guild.id,
    channelId: channel.id,
    messageId: sent.id,
    authorId,
    feedId: feed.id,
    template: feed.template,
    content: draft.content,
    mediaFiles: names,
  });
  return sent;
}

module.exports = { publishPost };
