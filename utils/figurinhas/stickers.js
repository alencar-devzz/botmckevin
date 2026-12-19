const { PermissionFlagsBits, Routes } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../staffRoles");
const { isBypassUser } = require("../../bypass");

// Funções de apoio do comando de figurinhas (n!fig): limites do servidor, download, criação pela API,
// validação de nomes e tradução dos erros do Discord.
const MAX_FILE_BYTES = 512 * 1024; // limite do Discord para figurinhas (512 KiB)
const DOWNLOAD_TIMEOUT_MS = 15_000; // baixar o arquivo nunca pode prender a fila
const CALL_TIMEOUT_MS = 90_000; // nenhuma chamada ao Discord pode prender a fila
const NAME_MIN = 2;
const NAME_MAX = 30;
const DESC_MAX = 100;

const FORMAT_LABEL = { 1: "PNG", 2: "APNG", 3: "Lottie", 4: "GIF" };
const STICKER_TYPE_STANDARD = 1; // figurinha padrão do Discord (pacotes oficiais): não dá para copiar
const FORMAT_LOTTIE = 3;

// ---------- Permissões ----------

// Quem pode abrir e usar o painel: equipe do servidor ou quem tem "Gerenciar expressões"
function canManage(member) {
  if (!member) return false;
  if (isBypassUser(member)) return true;
  if (member.permissions?.has?.(PermissionFlagsBits.ManageGuildExpressions)) return true;
  return Boolean(member.roles?.cache?.hasAny?.(...ALL_STAFF_ROLE_IDS));
}

const botCanManage = (guild) => Boolean(guild.members?.me?.permissions?.has(PermissionFlagsBits.ManageGuildExpressions));

// ---------- Limites ----------

// Vagas de figurinhas por nível de impulso (servidores com MORE_STICKERS têm 60)
function stickerLimit(guild) {
  const tier = Number(guild.premiumTier) || 0;
  const byTier = tier >= 3 ? 60 : tier === 2 ? 30 : tier === 1 ? 15 : 5;
  return guild.features?.includes("MORE_STICKERS") ? Math.max(60, byTier) : byTier;
}

// ---------- Lista ----------

const byId = (a, b) => {
  const x = BigInt(a.id);
  const y = BigInt(b.id);
  return x < y ? -1 : x > y ? 1 : 0;
};

// Sempre busca no Discord: o cache do discord.js não remove figurinhas apagadas por REST
async function loadStickers(guild) {
  const all = await guild.stickers.fetch();
  return [...all.values()].sort(byId);
}

const formatLabel = (sticker) => FORMAT_LABEL[sticker?.format] ?? "PNG";

function stickerUrl(sticker) {
  if (sticker?.url) return sticker.url;
  return `https://cdn.discordapp.com/stickers/${sticker.id}.${sticker?.format === 4 ? "gif" : "png"}`;
}

// ---------- Nomes e textos ----------

function checkName(raw) {
  const value = String(raw ?? "").trim();
  if (value.length < NAME_MIN || value.length > NAME_MAX) {
    return { ok: false, error: `O nome precisa ter de ${NAME_MIN} a ${NAME_MAX} caracteres.` };
  }
  return { ok: true, value };
}

function checkDescription(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: true, value: "" };
  if (value.length < 2 || value.length > DESC_MAX) {
    return { ok: false, error: `A descrição precisa ficar vazia ou ter de 2 a ${DESC_MAX} caracteres.` };
  }
  return { ok: true, value };
}

// O Discord guarda o "emoji relacionado" como o NOME do emoji (ex.: "sparkles"), com 2 a 200 caracteres.
// Aceita emoji comum (tabela abaixo), emoji personalizado (<:nome:id>) ou uma palavra. Se não reconhecer,
// usa o nome da figurinha para a criação nunca falhar por causa disso.
const EMOJI_TAGS = {
  "😀": "grinning", "😃": "smiley", "😄": "smile", "😁": "grin", "😆": "laughing", "😅": "sweat_smile",
  "😂": "joy", "🤣": "rofl", "😊": "blush", "😇": "innocent", "🙂": "slight_smile", "😉": "wink",
  "😍": "heart_eyes", "🥰": "smiling_face_with_3_hearts", "😘": "kissing_heart", "😋": "yum",
  "😛": "stuck_out_tongue", "😜": "stuck_out_tongue_winking_eye", "🤪": "zany_face", "😎": "sunglasses",
  "🤩": "star_struck", "🥳": "partying_face", "😏": "smirk", "😒": "unamused", "😞": "disappointed",
  "😢": "cry", "😭": "sob", "😡": "rage", "😠": "angry", "😱": "scream", "😨": "fearful", "😳": "flushed",
  "🥺": "pleading_face", "😴": "sleeping", "🤔": "thinking", "🙄": "rolling_eyes", "😬": "grimacing",
  "🤯": "exploding_head", "🥵": "hot_face", "🥶": "cold_face", "🤢": "nauseated_face", "😈": "smiling_imp",
  "💀": "skull", "👻": "ghost", "🤡": "clown", "😐": "neutral_face", "😑": "expressionless", "😶": "no_mouth",
  "🙈": "see_no_evil", "🙉": "hear_no_evil", "🙊": "speak_no_evil", "👍": "thumbsup", "👎": "thumbsdown",
  "👏": "clap", "🙏": "pray", "💪": "muscle", "👀": "eyes", "🤝": "handshake", "🙌": "raised_hands",
  "🔥": "fire", "✨": "sparkles", "⭐": "star", "💯": "100", "💥": "boom", "❤": "heart", "💔": "broken_heart",
  "💖": "sparkling_heart", "💜": "purple_heart", "💙": "blue_heart", "💚": "green_heart", "💛": "yellow_heart",
  "🖤": "black_heart", "🤍": "white_heart", "🎉": "tada", "🎊": "confetti_ball", "🎮": "video_game",
  "🎵": "musical_note", "🍕": "pizza", "🍔": "hamburger", "☕": "coffee", "🍺": "beer", "🐱": "cat",
  "🐶": "dog", "🐸": "frog", "🌹": "rose", "🌙": "crescent_moon", "☀": "sunny", "🌈": "rainbow",
  "💸": "money_with_wings", "👑": "crown",
};

function makeTags(input, fallback) {
  const raw = String(input ?? "").trim();
  let tag = null;

  const custom = raw.match(/<a?:([A-Za-z0-9_]{2,32}):\d{17,21}>/);
  if (custom) tag = custom[1];
  else if (/[A-Za-z0-9]/.test(raw)) tag = raw.replace(/^:+|:+$/g, "").replace(/[\s,]+/g, "_");
  else tag = EMOJI_TAGS[raw.replace(/\uFE0F/g, "")] ?? null;

  if (!tag || tag.length < 2) tag = fallback;
  return String(tag).slice(0, 200);
}

// ---------- Erros ----------

const isRateLimit = (err) =>
  String(err?.name ?? "").startsWith("RateLimitError") || (err?.timeToReset != null && err?.route != null);

function reasonOf(err) {
  if (isRateLimit(err)) {
    const secs = Math.max(1, Math.ceil((Number(err.timeToReset ?? err.retryAfter) || 1000) / 1000));
    return `limite do Discord para criar figurinhas, tente de novo em ${secs}s`;
  }
  switch (err?.code) {
    case 30039:
      return "limite de figurinhas do servidor atingido";
    case 50013:
    case 50001:
      return "o bot não tem permissão para gerenciar expressões";
    case 10060:
      return "figurinha não encontrada (já foi removida)";
    case 50035:
      return err?.rawError?.errors
        ? `recusado pelo Discord: ${JSON.stringify(err.rawError.errors).slice(0, 80)}`
        : "arquivo, nome ou emoji inválido";
    case "TOO_BIG":
      return "arquivo maior que 512 KiB";
    case "BAD_FORMAT":
      return "formato não aceito (use PNG, APNG ou GIF)";
    case "TIMEOUT":
      return "o Discord demorou demais para responder";
    case "STANDARD":
      return "figurinha padrão do Discord não pode ser copiada";
    case "LOTTIE":
      return "figurinhas Lottie não são aceitas";
    case "STOPPED":
      return "encerrado durante o limite do Discord";
    default:
      return String(err?.message || err?.name || "erro desconhecido").slice(0, 90);
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout(promise, ms = CALL_TIMEOUT_MS, message = "o Discord demorou demais para responder") {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(message), { code: "TIMEOUT" })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// O discord.js, ao bater no limite de criação, espera em silêncio (às vezes por minutos) e o painel parecia travado.
// Aqui o limite da criação de figurinhas gera um erro na hora e a fila espera de forma visível.
function installRateLimitGuard(client) {
  const rest = client?.rest;
  if (!rest?.options || rest.options.__stickerGuard) return;
  const previous = rest.options.rejectOnRateLimit;
  rest.options.rejectOnRateLimit = async (data) => {
    if (!data?.global && /\/stickers/i.test(String(data?.route ?? "")) && String(data?.method).toUpperCase() === "POST") return true;
    if (typeof previous === "function") return previous(data);
    if (Array.isArray(previous)) return previous.some((route) => String(data?.route ?? "").startsWith(route.toLowerCase()));
    return Boolean(previous);
  };
  rest.options.__stickerGuard = true;
}

// ---------- Arquivo ----------

async function downloadFile(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`não consegui baixar o arquivo (HTTP ${res.status})`);
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_FILE_BYTES) throw Object.assign(new Error("arquivo maior que 512 KiB"), { code: "TOO_BIG" });
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_FILE_BYTES) throw Object.assign(new Error("arquivo maior que 512 KiB"), { code: "TOO_BIG" });
  return buffer;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Descobre o tipo pelo conteúdo do arquivo (PNG e APNG são PNG; o resto não é aceito pelo Discord)
function detectType(buffer) {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return { ext: "png", mime: "image/png" };
  if (buffer.length > 6 && buffer.subarray(0, 4).toString("latin1") === "GIF8") return { ext: "gif", mime: "image/gif" };
  return null;
}

// Cria a figurinha direto pela API para mandar o arquivo original, com o tipo certo, sem recomprimir
async function createSticker(guild, { buffer, name, tags, description, reason }) {
  const type = detectType(buffer);
  if (!type) throw Object.assign(new Error("formato não aceito"), { code: "BAD_FORMAT" });
  if (buffer.length > MAX_FILE_BYTES) throw Object.assign(new Error("arquivo maior que 512 KiB"), { code: "TOO_BIG" });

  installRateLimitGuard(guild.client);
  return withTimeout(
    guild.client.rest.post(Routes.guildStickers(guild.id), {
      appendToFormData: true,
      body: { name, tags, description: description ?? "" },
      files: [{ key: "file", name: `sticker.${type.ext}`, data: buffer, contentType: type.mime }],
      reason,
    })
  );
}

module.exports = {
  MAX_FILE_BYTES,
  CALL_TIMEOUT_MS,
  NAME_MIN,
  NAME_MAX,
  DESC_MAX,
  STICKER_TYPE_STANDARD,
  FORMAT_LOTTIE,
  canManage,
  botCanManage,
  stickerLimit,
  loadStickers,
  formatLabel,
  stickerUrl,
  checkName,
  checkDescription,
  makeTags,
  isRateLimit,
  reasonOf,
  wait,
  withTimeout,
  installRateLimitGuard,
  downloadFile,
  detectType,
  createSticker,
};
