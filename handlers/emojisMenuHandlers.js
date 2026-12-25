const { MessageFlags } = require("discord.js");
const ui = require("../ui/emojisMenu");
const { canConfigureSystem } = require("../utils/access");
const { botCanManage } = require("../utils/figurinhas/stickers");
const e = require("../utils/emojis/emojis");
const addEmoji = require("../utils/addEmoji/collector");

const OK = "<:completed:1585768679222808749>";
const FAIL = "<:failed:1585768681160442119>";
const IDLE_MS = 5 * 60 * 1000;
const MAX_MS = 14 * 60 * 1000; // o token da interação vale 15 minutos
const MAX_PER_MESSAGE = 50;
const sessions = new Map(); // servidor:canal:pessoa

const key = (guildId, channelId, userId) => `${guildId}:${channelId}:${userId}`;
const keyOf = (i) => key(i.guildId, i.channelId, i.user.id);
const view = (components) => ({ components, allowedMentions: { parse: [] } });
const say = (i, content) => i.reply({ content, flags: MessageFlags.Ephemeral });
const slotsOf = async (guild) => e.countSlots(guild, await e.loadEmojis(guild));
const show = async (i, build) => {
  const payload = view(build);
  return i.deferred || i.replied ? i.editReply(payload) : i.update(payload);
};

async function openEmojis(interaction) {
  const emojis = await e.loadEmojis(interaction.guild);
  return show(interaction, ui.home(interaction.guild, emojis));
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
  const free = await slotsOf(session.guild);
  if (!session.closed) await session.interaction.editReply(view(ui.importing(session, free))).catch(() => {});
}

async function finish(session, reason, interaction = session.interaction) {
  if (session.closed) return;
  session.closed = true;
  clearTimeout(session.timer);
  if (sessions.get(session.key) === session) sessions.delete(session.key);
  await session.chain;
  const free = await slotsOf(session.guild);
  await interaction.editReply(view(ui.ended(session, free, reason))).catch(() => {});
}

// Usado pelas Figurinhas: só uma coleta por vez, senão a mesma imagem entraria nos dois
function stop(sessionKey, reason) {
  const session = sessions.get(sessionKey);
  if (session) finish(session, reason).catch((err) => console.error("[EMOJIS] encerrar:", err?.message ?? err));
}

function jobsOf(message) {
  const fileName = (value) => String(value ?? "").split("?")[0].split("/").pop().replace(/\.\w+$/, "");
  const content = message.content ?? "";
  const links = (content.match(/https:\/\/[^\s<>]+/g) ?? []).filter((url) => !/cdn\.discordapp\.com\/emojis\//i.test(url));
  return [
    ...addEmoji.parseEmojis(content), // emojis de outros servidores (marcação ou link da CDN)
    ...[...message.stickers.values()].map((x) => ({ name: x.name, url: x.url })),
    ...[...message.attachments.values()].map((x) => ({ name: fileName(x.name), url: x.url })),
    ...links.map((url) => ({ name: fileName(url), url })),
  ].slice(0, MAX_PER_MESSAGE);
}

// Chamado pelo events/emojiCollector.js
async function collect(message) {
  const session = sessions.get(key(message.guild.id, message.channelId, message.author.id));
  if (!session) return;
  // /addemoji aberto depois: ele passa a receber, para o emoji não entrar duas vezes
  const other = addEmoji.findSession(message.guild.id, message.channelId, message.author.id);
  if (other && !other.closed) return finish(session, "Encerrada porque você abriu o /addemoji.");

  const jobs = jobsOf(message);
  if (!jobs.length) return;
  arm(session);
  session.chain = session.chain.then(async () => {
    let ok = 0;
    let bad = 0;
    for (const job of jobs) {
      if (session.closed) break;
      const name = session.name
        ? e.numberedName(session.name, session.added.length + 1)
        : e.cleanName(job.name) || "emoji";
      try {
        session.added.push(await e.createEmoji(session.guild, job.url, { name, user: session.user }));
        ok++;
      } catch (err) {
        console.error("[EMOJIS] coleta:", err?.message ?? err);
        session.failed.push(`${name}: ${e.reasonOf(err)}`);
        bad++;
      }
      if (!session.closed) arm(session);
      await refresh(session);
    }
    if (ok) await message.react(OK).catch(() => {});
    if (bad) await message.react(FAIL).catch(() => {});
  }).catch((err) => console.error("[EMOJIS] coleta:", err?.message ?? err));
}

async function startImport(interaction, name) {
  const sessionKey = keyOf(interaction);
  const previous = sessions.get(sessionKey);
  if (previous) {
    previous.closed = true;
    clearTimeout(previous.timer);
  }
  require("./figurinhasMenuHandlers").stop(sessionKey, "Encerrada porque você abriu a importação de emojis.");
  const other = addEmoji.findSession(interaction.guildId, interaction.channelId, interaction.user.id);
  if (other && !other.closed) {
    addEmoji.finalize(other, "menu").then((payload) => other.interaction.editReply(payload)).catch(() => {});
  }

  const session = {
    key: sessionKey, guild: interaction.guild, interaction, name,
    user: interaction.user.username, added: [], failed: [], chain: Promise.resolve(), startedAt: Date.now(),
  };
  sessions.set(sessionKey, session);
  arm(session);
  return refresh(session);
}

// ---------- Interações ----------

async function handleEmos(interaction) {
  if (!(await canConfigureSystem(interaction.member, "emojis"))) return say(interaction, "Você não pode usar este sistema.");
  const { guild, customId } = interaction;
  if (!botCanManage(guild)) return say(interaction, "Preciso da permissão **Gerenciar expressões**.");
  const [, action, arg] = customId.split(":");

  if (action === "imp" || action === "add") {
    const free = await slotsOf(guild);
    if (!free.free && !free.freeAnimated) return say(interaction, "Não há vagas livres. Exclua um emoji em **Abrir**.");
    return interaction.showModal(action === "imp" ? ui.importModal() : ui.addModal(free));
  }

  if (action === "m") {
    const raw = interaction.fields.getTextInputValue("name").trim();
    const base = e.cleanName(raw);
    await interaction.deferUpdate();
    if (raw && !base) {
      return interaction.followUp({
        content: `O nome precisa ter de ${e.NAME_MIN} a ${e.NAME_MAX} letras, números ou _.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    if (arg === "imp") return startImport(interaction, base);

    const result = { added: [], failed: [] };
    for (const file of interaction.fields.getUploadedFiles("file", true).values()) {
      const name = base
        ? e.numberedName(base, result.added.length + 1)
        : e.cleanName(file.name.replace(/\.\w+$/, "")) || "emoji";
      try {
        result.added.push(await e.createEmoji(guild, file.url, { name, user: interaction.user.username }));
      } catch (err) {
        console.error("[EMOJIS] envio:", err?.message ?? err);
        result.failed.push(`${name}: ${e.reasonOf(err)}`);
      }
    }
    return interaction.editReply(view(ui.saved(guild, await e.loadEmojis(guild), result)));
  }

  await interaction.deferUpdate().catch(() => {});

  if (action === "stop") {
    const session = sessions.get(keyOf(interaction));
    if (session) return finish(session, "Você encerrou o recebimento.", interaction);
    return openEmojis(interaction);
  }
  if (action === "home") return openEmojis(interaction);

  let emojis = await e.loadEmojis(guild);
  if (action === "del") {
    const emoji = emojis.find((x) => x.id === interaction.values[0]);
    if (emoji) return show(interaction, ui.confirm(emoji));
  }
  if (action === "delok" && emojis.some((x) => x.id === arg)) {
    await guild.emojis.delete(arg, `Excluído no /menu por ${interaction.user.username}`);
    emojis = emojis.filter((x) => x.id !== arg);
  }
  return show(interaction, ui.list(guild, emojis, action === "page" ? Number(arg) : 0));
}

module.exports = { handleEmos, openEmojis, collect, stop };
