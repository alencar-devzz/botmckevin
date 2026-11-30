const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");

// Imagem (card) que acompanha os logs de mensagem apagada e editada:
//   ORIGEM  servidor › #canal
//   MENSAGEM APAGADA
//   [avatar] autor  data
//           texto da mensagem
//   ID DO USUÁRIO · ID DO SERVIDOR · ID DO CANAL · ID DA MENSAGEM
// Se algo falhar (fonte, imagem, memória), renderMessageCard devolve null e o log sai só com o texto.

const W = 960;
const PAD = 32;
const COLORS = {
  card: "#18181c",
  box: "#2a2a2f",
  label: "#8d8d95",
  text: "#f2f3f5",
  soft: "#b5b7bd",
  line: "#34343a",
  chip: "#2f3252",
  chipText: "#c9cdfb",
};

// A fonte vem do pacote dejavu-fonts-ttf (não depende das fontes do servidor da Render)
let SANS = "sans-serif";
let BOLD = "sans-serif";
let MONO = "monospace";
try {
  GlobalFonts.registerFromPath(require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf"), "LogSans");
  GlobalFonts.registerFromPath(require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf"), "LogBold");
  SANS = "LogSans, sans-serif";
  BOLD = "LogBold, sans-serif";
  MONO = "LogSans, sans-serif";
  try {
    GlobalFonts.registerFromPath(require.resolve("dejavu-fonts-ttf/ttf/DejaVuSansMono.ttf"), "LogMono");
    MONO = "LogMono, monospace";
  } catch {}
} catch (err) {
  console.error("[LOGS] Fonte DejaVu indisponível, usando a padrão:", err.message);
}

// ---------- imagens ----------
const imageCache = new Map(); // url -> Promise<Image|null>
function loadImageFromUrl(url) {
  if (!url) return Promise.resolve(null);
  const safe = String(url).replace(/\.webp(\?|$)/, ".png$1"); // o CDN do Discord converte sozinho
  let promise = imageCache.get(safe);
  if (!promise) {
    promise = fetch(safe, { signal: AbortSignal.timeout(6000) })
      .then(async (res) => (res.ok ? loadImage(Buffer.from(await res.arrayBuffer())) : null))
      .catch(() => null)
      .then((img) => {
        if (!img) imageCache.delete(safe); // tenta de novo na próxima vez
        return img;
      });
    imageCache.set(safe, promise);
    if (imageCache.size > 60) imageCache.delete(imageCache.keys().next().value);
  }
  return promise;
}

// ---------- desenho ----------
function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function circleImage(ctx, img, x, y, size, fallback = COLORS.line) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (img) ctx.drawImage(img, x, y, size, size);
  else {
    ctx.fillStyle = fallback;
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
}

function squareImage(ctx, img, x, y, size, radius) {
  ctx.save();
  roundRect(ctx, x, y, size, size, radius);
  ctx.clip();
  ctx.drawImage(img, x, y, size, size);
  ctx.restore();
}

function smallLabel(ctx, label, x, y) {
  ctx.fillStyle = COLORS.label;
  ctx.font = `14px ${BOLD}`;
  try {
    ctx.letterSpacing = "1px";
  } catch {}
  ctx.textBaseline = "alphabetic";
  ctx.fillText(String(label).toUpperCase(), x, y);
  try {
    ctx.letterSpacing = "0px";
  } catch {}
}

// Quebra o texto em linhas que cabem na largura (palavras longas são cortadas no meio)
function wrapText(ctx, raw, maxWidth, maxLines) {
  const lines = [];
  let truncated = false;
  const push = (line) => {
    if (lines.length >= maxLines) truncated = true;
    else lines.push(line);
  };

  for (const paragraph of String(raw).split(/\r?\n/)) {
    if (truncated) break;
    if (!paragraph.trim()) {
      push("");
      continue;
    }
    let line = "";
    for (const word of paragraph.split(" ")) {
      let rest = word;
      while (ctx.measureText(rest).width > maxWidth) {
        // palavra maior que a linha inteira: corta onde couber
        let cut = rest.length;
        while (cut > 1 && ctx.measureText(rest.slice(0, cut)).width > maxWidth) cut--;
        if (line) {
          push(line);
          line = "";
        }
        push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      const attempt = line ? `${line} ${rest}` : rest;
      if (ctx.measureText(attempt).width <= maxWidth) line = attempt;
      else {
        push(line);
        line = rest;
      }
      if (truncated) break;
    }
    if (!truncated && line !== "") push(line);
  }

  if (truncated && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines.length ? lines : [""];
}

// 29/11/2026, 21:25:35 (horário de Brasília)
function formatCardTime(date) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(date));
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("day")}/${get("month")}/${get("year")}, ${get("hour")}:${get("minute")}:${get("second")}`;
}

// Deixa o texto legível no card: emoji personalizado vira :nome: e menções viram @usuário / #canal / @cargo
function cleanForCard(text) {
  return String(text ?? "")
    .replace(/<a?:(\w+):\d+>/g, ":$1:")
    .replace(/<@!?\d+>/g, "@usuário")
    .replace(/<@&\d+>/g, "@cargo")
    .replace(/<#\d+>/g, "#canal");
}

// spec = {
//   guild,                       servidor (nome e ícone)
//   channelName,                 nome do canal
//   label,                       "Mensagem apagada" | "Mensagem editada"
//   boxes: [{ heading?, name, avatarUrl, time, content, note?, maxLines? }],
//   ids: [["ID do usuário", "123"], ...]
// }
async function renderMessageCard(spec) {
  try {
    const { guild, channelName, label, boxes, ids } = spec;
    const innerW = W - PAD * 2;

    const [guildIcon, ...avatars] = await Promise.all([
      loadImageFromUrl(guild?.iconURL?.({ extension: "png", size: 128 })),
      ...boxes.map((b) => loadImageFromUrl(b.avatarUrl)),
    ]);

    // ----- 1ª passada: mede tudo para saber a altura -----
    const probe = createCanvas(10, 10).getContext("2d");
    const BOX_PAD = 22;
    const TEXT_X = BOX_PAD + 44 + 16; // avatar de 44px + espaço
    const textW = innerW - TEXT_X - BOX_PAD;
    const LINE_H = 28;

    probe.font = `20px ${SANS}`;
    const laid = boxes.map((b) => {
      const body = wrapText(probe, cleanForCard(b.content) || " ", textW, b.maxLines ?? 12);
      const noteH = b.note ? 30 : 0;
      const headingH = b.heading ? 26 : 0;
      // cabeçalho (autor + data) 52px até a 1ª linha, mais 10px de respiro embaixo
      const height = BOX_PAD * 2 + headingH + 62 + (body.length - 1) * LINE_H + noteH;
      return { body, height };
    });

    const BOX_GAP = 14;
    const boxesH = laid.reduce((sum, l) => sum + l.height, 0) + BOX_GAP * (laid.length - 1);
    const H = 247 + boxesH;

    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");

    // ----- fundo -----
    ctx.fillStyle = COLORS.card;
    roundRect(ctx, 0, 0, W, H, 28);
    ctx.fill();

    // ----- ORIGEM -----
    let y = PAD;
    smallLabel(ctx, "Origem", PAD, y + 14);

    const rowY = y + 28;
    circleImage(ctx, guildIcon, PAD, rowY + 4, 30);
    ctx.fillStyle = COLORS.text;
    ctx.font = `20px ${BOLD}`;
    const guildName = String(guild?.name ?? "Servidor");
    ctx.fillText(guildName, PAD + 42, rowY + 27);
    let chipX = PAD + 42 + ctx.measureText(guildName).width + 12;
    ctx.fillStyle = COLORS.label;
    ctx.font = `20px ${SANS}`;
    ctx.fillText("›", chipX, rowY + 26);
    chipX += 26;

    const chipLabel = `# ${channelName ?? "canal"}`;
    ctx.font = `17px ${BOLD}`;
    const chipW = Math.min(ctx.measureText(chipLabel).width + 24, innerW - chipX - 120);
    ctx.fillStyle = COLORS.chip;
    roundRect(ctx, chipX, rowY + 5, chipW, 28, 7);
    ctx.fill();
    ctx.fillStyle = COLORS.chipText;
    ctx.save();
    ctx.beginPath();
    ctx.rect(chipX, rowY, chipW, 40);
    ctx.clip();
    ctx.fillText(chipLabel, chipX + 12, rowY + 25);
    ctx.restore();

    // ícone do servidor no canto direito
    if (guildIcon) squareImage(ctx, guildIcon, W - PAD - 64, PAD, 64, 16);

    // ----- rótulo da ação -----
    y = rowY + 38 + 18;
    smallLabel(ctx, label, PAD, y);
    y += 14;

    // ----- caixas de mensagem -----
    boxes.forEach((b, i) => {
      const { body, height } = laid[i];
      ctx.fillStyle = COLORS.box;
      roundRect(ctx, PAD, y, innerW, height, 16);
      ctx.fill();

      let cy = y + BOX_PAD;
      if (b.heading) {
        smallLabel(ctx, b.heading, PAD + BOX_PAD, cy + 12);
        cy += 26;
      }

      circleImage(ctx, avatars[i], PAD + BOX_PAD, cy, 44);

      // autor e data na mesma linha
      ctx.fillStyle = COLORS.text;
      ctx.font = `20px ${BOLD}`;
      const name = String(b.name ?? "Desconhecido");
      const nameX = PAD + TEXT_X;
      ctx.fillText(name, nameX, cy + 20);
      const nameW = ctx.measureText(name).width; // medido com a fonte em negrito
      ctx.fillStyle = COLORS.label;
      ctx.font = `15px ${SANS}`;
      ctx.fillText(b.time ?? "", nameX + nameW + 12, cy + 20);

      // texto da mensagem
      ctx.fillStyle = COLORS.text;
      ctx.font = `20px ${SANS}`;
      let ty = cy + 52;
      for (const line of body) {
        ctx.fillText(line, nameX, ty);
        ty += LINE_H;
      }
      if (b.note) {
        ctx.fillStyle = COLORS.soft;
        ctx.font = `16px ${SANS}`;
        ctx.fillText(b.note, nameX, ty + 2);
      }
      y += height + BOX_GAP;
    });
    y -= BOX_GAP;

    // ----- linha e IDs -----
    y += 28;
    ctx.fillStyle = COLORS.line;
    ctx.fillRect(PAD, y, innerW, 1);
    y += 26;

    const colW = innerW / ids.length;
    ids.forEach(([idLabel, value], i) => {
      const x = PAD + colW * i;
      smallLabel(ctx, idLabel, x, y + 8);
      ctx.fillStyle = COLORS.text;
      ctx.font = `15px ${MONO}`;
      ctx.fillText(String(value ?? "—"), x, y + 34);
    });

    return await canvas.encode("png");
  } catch (err) {
    console.error("[LOGS] Não consegui montar o card da mensagem:", err.message);
    return null;
  }
}

module.exports = { renderMessageCard, formatCardTime };
