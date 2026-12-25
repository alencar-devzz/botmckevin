const { MessageFlags } = require("discord.js");
const ui = require("../ui/figurinhasMenu");
const { canConfigureSystem } = require("../utils/access");
const s = require("../utils/figurinhas/stickers");
const { prepare } = require("../utils/figurinhas/files");

const OK = "<:completed:1585768679222808749>";
const FAIL = "<:failed:1585768681160442119>";
const IDLE_MS = 5 * 60 * 1000;
const MAX_MS = 14 * 60 * 1000; // o token da interação vale 15 minutos
const sessions = new Map(); // servidor:canal:pessoa

const key = (guildId, channelId, userId) => `${guildId}:${channelId}:${userId}`;
const keyOf = (i) => key(i.guildId, i.channelId, i.user.id);
const view = (components) => ({ components, allowedMentions: { parse: [] } });
const say = (i, content) => i.reply({ content, flags: MessageFlags.Ephemeral });
const freeSlots = async (guild) => Math.max(0, s.stickerLimit(guild) - (await s.loadStickers(guild)).length);
const show = async (i, build) => {
  const payload = view(build);
  return i.deferred || i.replied ? i.editReply(payload) : i.update(payload);
};

async function openFigurinhas(interaction) {
  const stickers = await s.loadStickers(interaction.guild);
  return show(interaction, ui.home(interaction.guild, stickers.length));
}

async function create(guild, url, { name, tags, description, user }) {
  const { buffer, adjusted } = await prepare(url);
  await s.createSticker(guild, { buffer, name, tags, description, reason: `Figurinhas do /menu, por ${user}` });
  return { name, adjusted };
}

// ---------- Coleta pelo chat ----------

function arm(session) {
  clearTimeout(session.timer);
  session.expiresAt = Math.min(Date.now() + IDLE_MS, session.startedAt + MAX_MS);
  session.timer = setTimeout(() => finish(session, "Fechada por tempo."), session.expiresAt - Date.now());
  session.timer.unref?.();
}

async function refresh(session) {
  if (session.closed) return;
  const free = await freeSlots(session.guild);
  if (!session.closed) await session.interaction.editReply(view(ui.importing(session, free))).catch(() => {});
}

async function finish(session, reason, interaction = session.interaction) {
  if (session.closed) return;
  session.closed = true;
  clearTimeout(session.timer);
  sessions.delete(session.key);
  await session.chain;
  const free = await freeSlots(session.guild);
  await interaction.editReply(view(ui.ended(session, free, reason))).catch(() => {});
}

// Chamado pelo events/figurinhaCollector.js
async function collect(message) {
  const session = sessions.get(key(message.guild.id, message.channelId, message.author.id));
  if (!session) return;
  const urls = [
    ...[...message.stickers.values()].map((x) => x.url),
    ...[...message.attachments.values()].map((x) => x.url),
    ...(message.content.match(/https:\/\/[^\s<>]+/g) ?? []),
  ].slice(0, 10);
  if (!urls.length) return;
  arm(session);
  session.chain = session.chain.then(async () => {
    let ok = 0;
    let bad = 0;
    for (const url of urls) {
      try {
        session.added.push(await create(session.guild, url, session));
        ok++;
      } catch (err) {
        console.error("[FIGURINHAS] coleta:", err?.message ?? err);
        session.failed.push(s.reasonOf(err));
        bad++;
      }
    }
    if (ok) await message.react(OK).catch(() => {});
    if (bad) await message.react(FAIL).catch(() => {});
    await refresh(session);
  }).catch((err) => console.error("[FIGURINHAS] coleta:", err?.message ?? err));
}

// Usado pelos Emojis, pelo mesmo motivo
function stop(sessionKey, reason) {
  const session = sessions.get(sessionKey);
  if (session) finish(session, reason).catch((err) => console.error("[FIGURINHAS] encerrar:", err?.message ?? err));
}

// ---------- Interações ----------

async function handleFigs(interaction) {
  if (!(await canConfigureSystem(interaction.member, "figurinhas"))) return say(interaction, "Você não pode usar este sistema.");
  const { guild, customId } = interaction;
  if (!s.botCanManage(guild)) return say(interaction, "Preciso da permissão **Gerenciar expressões**.");
  const [, action, arg] = customId.split(":");

  if (action === "imp" || action === "add") {
    const free = await freeSlots(guild);
    if (!free) return say(interaction, "Não há vagas livres. Exclua uma figurinha em **Abrir**.");
    return interaction.showModal(action === "imp" ? ui.importModal() : ui.addModal(free));
  }

  if (action === "m") {
    const field = (id) => interaction.fields.getTextInputValue(id).trim();
    await interaction.deferUpdate();
    if (arg === "imp") {
      const check = s.checkName(field("name"));
      if (!check.ok) return interaction.followUp({ content: check.error, flags: MessageFlags.Ephemeral });
      const previous = sessions.get(keyOf(interaction));
      if (previous) clearTimeout(previous.timer);
      // só uma coleta por vez: a mesma imagem não pode virar figurinha e emoji
      require("./emojisMenuHandlers").stop(keyOf(interaction), "Encerrada porque você abriu a importação de figurinhas.");
      const session = {
        key: keyOf(interaction), guild, interaction,
        name: check.value, tags: s.makeTags(field("emoji"), check.value), description: "",
        user: interaction.user.username, added: [], failed: [], chain: Promise.resolve(), startedAt: Date.now(),
      };
      sessions.set(session.key, session);
      arm(session);
      return refresh(session);
    }
    const desc = s.checkDescription(field("desc"));
    if (!desc.ok) return interaction.followUp({ content: desc.error, flags: MessageFlags.Ephemeral });
    const result = { added: [], failed: [] };
    for (const file of interaction.fields.getUploadedFiles("file", true).values()) {
      let name = field("name") || file.name.replace(/\.\w+$/, "").slice(0, s.NAME_MAX);
      if (name.length < s.NAME_MIN) name = "figurinha";
      try {
        result.added.push(await create(guild, file.url, { name, tags: s.makeTags(field("emoji"), name), description: desc.value, user: interaction.user.username }));
      } catch (err) {
        console.error("[FIGURINHAS] envio:", err?.message ?? err);
        result.failed.push(`${name}: ${s.reasonOf(err)}`);
      }
    }
    const stickers = await s.loadStickers(guild);
    return interaction.editReply(view(ui.saved(guild, stickers.length, result)));
  }

  await interaction.deferUpdate().catch(() => {});

  if (action === "stop") {
    const session = sessions.get(keyOf(interaction));
    if (session) return finish(session, "Você encerrou o recebimento.", interaction);
    return openFigurinhas(interaction);
  }
  if (action === "home") return openFigurinhas(interaction);

  let stickers = await s.loadStickers(guild);
  if (action === "del") {
    const sticker = stickers.find((x) => x.id === interaction.values[0]);
    if (sticker) return show(interaction, ui.confirm(sticker));
  }
  if (action === "delok" && stickers.some((x) => x.id === arg)) {
    await guild.stickers.delete(arg, `Excluída no /menu por ${interaction.user.username}`);
    stickers = stickers.filter((x) => x.id !== arg);
  }
  return show(interaction, ui.list(guild, stickers, action === "page" ? Number(arg) : 0));
}

module.exports = { handleFigs, openFigurinhas, collect, stop };
