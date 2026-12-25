// Funções de apoio do sistema Emojis do /menu: limites do servidor, lista, nomes, criação e erros.
const { safeFetch } = require("../figurinhas/files");
const { wait, withTimeout, isRateLimit } = require("../figurinhas/stickers");
const { installRateLimitGuard } = require("../addEmoji/collector");

const MAX_FILE_BYTES = 256 * 1024; // limite do Discord para emojis (256 KiB)
const NAME_MIN = 2;
const NAME_MAX = 32;
const MAX_RATE_WAIT_MS = 30_000; // limite maior que isso vira falha, para o painel não parecer travado
const MAX_RATE_RETRIES = 2;

// ---------- Limites e lista ----------

// Vagas por nível de impulso. Estáticos e animados têm vagas separadas, com o mesmo total cada.
function emojiLimit(guild) {
  const tier = Number(guild.premiumTier) || 0;
  const byTier = tier >= 3 ? 250 : tier === 2 ? 150 : tier === 1 ? 100 : 50;
  return guild.features?.includes("MORE_EMOJI") ? Math.max(200, byTier) : byTier;
}

// Emojis de integrações (Twitch etc.) ficam de fora: não dá para excluir e não ocupam vaga
async function loadEmojis(guild) {
  const all = await guild.emojis.fetch();
  return [...all.values()]
    .filter((e) => !e.managed)
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

function countSlots(guild, emojis) {
  const limit = emojiLimit(guild);
  const animated = emojis.filter((e) => e.animated).length;
  const still = emojis.length - animated;
  return { limit, still, animated, free: Math.max(0, limit - still), freeAnimated: Math.max(0, limit - animated) };
}

const markup = (e) => `<${e.animated ? "a" : ""}:${e.name}:${e.id}>`;
const emojiUrl = (e) => `https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? "gif" : "png"}?size=128`;

// ---------- Nomes ----------

// O Discord só aceita letras sem acento, números e _ no nome
function cleanName(raw) {
  const name = String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, NAME_MAX);
  return name.length >= NAME_MIN ? name : "";
}

// Vários arquivos com o mesmo nome base: nome, nome_2, nome_3...
function numberedName(base, index) {
  if (index <= 1) return base;
  const suffix = `_${index}`;
  return `${base.slice(0, NAME_MAX - suffix.length)}${suffix}`;
}

// ---------- Arquivo ----------

function mimeOf(buffer) {
  const head = buffer.subarray(0, 12).toString("latin1");
  if (head.startsWith("\x89PNG")) return "image/png";
  if (head.startsWith("GIF8")) return "image/gif";
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (head.startsWith("RIFF") && head.slice(8) === "WEBP") return "image/webp";
  return null;
}

// Baixa a imagem e, se passar de 256 KiB, reduz (GIF não é reduzido para não perder a animação)
async function prepare(url) {
  const buffer = await safeFetch(url);
  const mime = mimeOf(buffer);
  if (mime && buffer.length <= MAX_FILE_BYTES) return { buffer, mime, adjusted: false };
  if (mime === "image/gif") throw new Error("GIF acima de 256 KiB");

  const { createCanvas, loadImage } = require("@napi-rs/canvas");
  const image = await loadImage(buffer).catch(() => {
    throw new Error("o link ou arquivo não é uma imagem");
  });
  for (const side of [128, 96, 64]) {
    const canvas = createCanvas(side, side);
    const scale = Math.min(side / image.width, side / image.height);
    const [w, h] = [image.width * scale, image.height * scale];
    canvas.getContext("2d").drawImage(image, (side - w) / 2, (side - h) / 2, w, h);
    const out = canvas.toBuffer("image/png");
    if (out.length <= MAX_FILE_BYTES) return { buffer: out, mime: "image/png", adjusted: true };
  }
  throw new Error("não consegui reduzir a imagem para 256 KiB");
}

// ---------- Criação ----------

async function createEmoji(guild, url, { name, user }) {
  const { buffer, mime, adjusted } = await prepare(url);
  const attachment = `data:${mime};base64,${buffer.toString("base64")}`;
  installRateLimitGuard(guild.client); // sem isso o discord.js espera o limite em silêncio

  for (let attempt = 0; ; attempt++) {
    try {
      const emoji = await withTimeout(guild.emojis.create({ attachment, name, reason: `Emojis do /menu, por ${user}` }));
      return { name: emoji.name, markup: markup(emoji), adjusted };
    } catch (err) {
      if (!isRateLimit(err)) throw err;
      const ms = Math.max(Number(err.timeToReset ?? err.retryAfter) || 0, 1000) + 500;
      if (attempt >= MAX_RATE_RETRIES || ms > MAX_RATE_WAIT_MS) throw err;
      await wait(ms);
    }
  }
}

function reasonOf(err) {
  if (isRateLimit(err)) {
    const secs = Math.max(1, Math.ceil((Number(err.timeToReset ?? err.retryAfter) || 1000) / 1000));
    return `limite do Discord para criar emojis, tente de novo em ${secs}s`;
  }
  switch (err?.code) {
    case 30008:
      return "limite de emojis estáticos do servidor atingido";
    case 30018:
      return "limite de emojis animados do servidor atingido";
    case 50013:
    case 50001:
      return "o bot não tem permissão para criar expressões";
    case 50035:
      return err?.rawError?.errors
        ? `recusado pelo Discord: ${JSON.stringify(err.rawError.errors).slice(0, 80)}`
        : "imagem ou nome inválido";
    default:
      return String(err?.message || err?.name || "erro desconhecido").slice(0, 90);
  }
}

module.exports = {
  NAME_MIN,
  NAME_MAX,
  emojiLimit,
  loadEmojis,
  countSlots,
  markup,
  emojiUrl,
  cleanName,
  numberedName,
  createEmoji,
  reasonOf,
};
