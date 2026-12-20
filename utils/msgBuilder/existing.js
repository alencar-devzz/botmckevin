const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const store = require("./store");

// Edição de mensagens já publicadas pelo bot: localiza a mensagem (por ID ou link) e converte o conteúdo
// em blocos do rascunho. Botões não são importados (precisam ser recriados no editor).

const SNOWFLAKE = /^\d{17,20}$/;
const LINK = /discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/i;

const hex = (n) => (Number.isInteger(n) ? `#${n.toString(16).padStart(6, "0").toUpperCase()}` : null);

// Canais onde dá para procurar a mensagem (o bot e a pessoa precisam enxergar o canal)
const searchable = (guild, member) =>
  [...guild.channels.cache.values()].filter((c) => {
    if (!c.isTextBased() || c.isVoiceBased?.() || c.isThread?.()) return false;
    const me = c.permissionsFor(guild.members.me);
    const you = c.permissionsFor(member);
    const need = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory];
    return me?.has(need) && you?.has(PermissionFlagsBits.ViewChannel);
  });

async function tryFetch(channel, id) {
  try {
    return await channel.messages.fetch(id);
  } catch {
    return null;
  }
}

// ref: ID da mensagem ou link. preferred: canal onde procurar primeiro (o do rascunho).
// Devolve { message } ou { error }.
async function findMessage({ guild, member, ref, preferred, byLink }) {
  const raw = String(ref ?? "").trim();
  let message = null;

  if (byLink) {
    const m = raw.match(LINK);
    if (!m) return { error: "Link inválido. Use o link da mensagem (botão direito > Copiar link da mensagem)." };
    if (m[1] !== guild.id) return { error: "Esse link é de outro servidor." };
    const channel = guild.channels.cache.get(m[2]);
    if (!channel?.isTextBased()) return { error: "Não encontrei o canal desse link." };
    message = await tryFetch(channel, m[3]);
  } else {
    if (!SNOWFLAKE.test(raw)) return { error: "ID inválido. Use só os números do ID da mensagem." };
    const channels = searchable(guild, member);
    channels.sort((a, b) => (b.id === preferred) - (a.id === preferred));
    for (let i = 0; i < channels.length && !message; i += 8) {
      const found = await Promise.all(channels.slice(i, i + 8).map((c) => tryFetch(c, raw)));
      message = found.find(Boolean) ?? null;
    }
  }

  if (!message) return { error: "Não encontrei essa mensagem. Confira se ela existe e se eu e você enxergamos o canal." };
  if (message.author.id !== guild.client.user.id) return { error: "Só consigo editar mensagens enviadas por mim." };

  const channel = message.channel;
  const mine = channel.permissionsFor(member);
  if (!mine?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
    return { error: "Você não tem permissão para enviar mensagens nesse canal." };
  }
  return { message };
}

async function keepImage({ guildId, userId, url }) {
  if (!url) return null;
  const name = `imagem.${(new URL(url).pathname.split(".").pop() || "png").toLowerCase().slice(0, 4)}`;
  const saved = await store.saveImage({ guildId, userId, file: { url, name, contentType: "", size: 0 } }).catch(() => null);
  return saved?.source ?? url;
}

// Converte a mensagem em blocos. Devolve { blocks, skippedButtons, truncated } ou { error }.
async function messageToBlocks(message, { guildId, userId }) {
  const blocks = [];
  let skippedButtons = 0;
  const own = { guildId, userId };

  if (message.flags.has(MessageFlags.IsComponentsV2)) {
    const walk = async (items, block) => {
      const lines = [];
      for (const c of items) {
        if (c.type === 10) lines.push(c.content);
        else if (c.type === 14) lines.push(c.spacing === 2 ? "[separador_largo]" : "[separador]");
        else if (c.type === 9) {
          for (const t of c.components ?? []) if (t.type === 10) lines.push(t.content);
          if (c.accessory?.type === 11 && !block.thumb) block.thumb = await keepImage({ ...own, url: c.accessory.media?.url });
          else if (c.accessory?.type === 2) skippedButtons += 1;
        } else if (c.type === 12) {
          const url = c.items?.[0]?.media?.url;
          if (url && !block.image) {
            block.image = await keepImage({ ...own, url });
            block.imagePos = lines.length ? "below" : "above";
          }
        } else if (c.type === 1) {
          skippedButtons += (c.components ?? []).filter((x) => x.type === 2 && x.style !== 5).length + (c.components ?? []).filter((x) => x.type === 2 && x.style === 5).length;
        }
      }
      block.text = lines.join("\n");
    };

    for (const top of message.components.map((c) => c.toJSON())) {
      const block = store.newBlock();
      if (top.type === 17) {
        block.color = hex(top.accent_color);
        await walk(top.components ?? [], block);
      } else if (top.type === 12) {
        block.layout = "image";
        await walk([top], block);
      } else if (top.type === 10 || top.type === 14 || top.type === 9) {
        await walk([top], block);
      } else continue;
      blocks.push(block);
    }
  } else if (message.embeds.length) {
    for (const e of message.embeds) {
      const block = store.newBlock();
      block.layout = "embed";
      block.color = hex(e.color);
      const parts = [];
      if (e.title) parts.push(`**${e.title}**`);
      if (e.description) parts.push(e.description);
      for (const f of e.fields ?? []) parts.push(`**${f.name}**\n${f.value}`);
      block.text = parts.join("\n\n");
      block.image = await keepImage({ ...own, url: e.image?.url });
      block.thumb = await keepImage({ ...own, url: e.thumbnail?.url });
      blocks.push(block);
    }
  } else {
    return { error: "Essa mensagem é só texto simples. Só edito mensagens feitas com container ou embed." };
  }

  if (!blocks.length) return { error: "Não encontrei conteúdo editável nessa mensagem." };
  const truncated = blocks.length > store.LIMITS.blocks;
  return { blocks: blocks.slice(0, store.LIMITS.blocks), skippedButtons, truncated };
}

module.exports = { findMessage, messageToBlocks };
