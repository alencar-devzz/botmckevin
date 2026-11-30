const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");

// Card (imagem) que acompanha os logs de mensagem apagada e editada.
//
// ESTILO "PRETO E BRANCO, SEM CORES":
//   - fundo preto liso, só preto, branco e cinza
//   - selo branco no topo e servidor + #canal à direita
//   - cada mensagem é um "balão de vidro" com avatar com anel, tag (ANTES / DEPOIS) e texto em área embutida
//   - na edição, uma seta conecta o ANTES ao DEPOIS
//   - IDs em células 2x2 com marcador lateral colorido
//
// Se algo falhar (fonte, imagem, memória), renderMessageCard devolve null e o log sai só com o texto.
//
// spec = {
//   guild,                        servidor (nome e ícone)
//   channelName,                  nome do canal
//   label,                        "Mensagem apagada" | "Mensagem editada"
//   boxes: [{ heading?, name, avatarUrl, time, content, note?, maxLines? }],
//   ids: [["ID do usuário", "123"], ...],
//   accent?                       cor (hex) para forçar outro tema
// }

const W = 1000;
const PAD = 40;
const INNER_W = W - PAD * 2;

// Sem cores: só preto, branco e cinza
const THEMES = {
  delete: { accent: "#e6e6e6" },
  edit: { accent: "#e6e6e6" },
  other: { accent: "#e6e6e6" },
};
const BEFORE_COLOR = "#8a8a8a";
const AFTER_COLOR = "#ffffff";

const INK = {
  white: "#fafafa",
  text: "#ececec",
  dim: "#8a8a8a",
  soft: "#c4c4c4",
  dark: "#0a0a0a",
};

// As fontes vêm do pacote dejavu-fonts-ttf (não dependem das fontes do servidor da Render)
let SANS = "sans-serif";
let BOLD = "sans-serif";
let MONO = "monospace";
let MONO_BOLD = "monospace";
function register(file, name) {
  try {
    GlobalFonts.registerFromPath(require.resolve(`dejavu-fonts-ttf/ttf/${file}`), name);
    return true;
  } catch {
    return false;
  }
}
if (register("DejaVuSans.ttf", "LogSans")) SANS = "LogSans, sans-serif";
if (register("DejaVuSans-Bold.ttf", "LogBold")) BOLD = "LogBold, sans-serif";
if (register("DejaVuSansMono.ttf", "LogMono")) MONO = "LogMono, monospace";
if (register("DejaVuSansMono-Bold.ttf", "LogMonoBold")) MONO_BOLD = "LogMonoBold, monospace";
else MONO_BOLD = MONO;
if (SANS === "sans-serif") console.error("[LOGS] Fonte DejaVu indisponível, usando a padrão.");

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

// ---------- utilidades de cor e desenho ----------
function rgba(hex, alpha) {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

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

function circleImage(ctx, img, cx, cy, size, fallbackColor, initial) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (img) ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
  else {
    ctx.fillStyle = rgba(fallbackColor, 0.28);
    ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    ctx.fillStyle = fallbackColor;
    ctx.font = `${Math.round(size * 0.46)}px ${BOLD}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(String(initial || "?").slice(0, 1).toUpperCase(), cx, cy + size * 0.16);
  }
  ctx.restore();
  ctx.textAlign = "left";
}

function ring(ctx, cx, cy, radius, color, width = 3) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function setSpacing(ctx, px) {
  try {
    ctx.letterSpacing = `${px}px`;
  } catch {}
}

function spacedWidth(ctx, str, spacing) {
  setSpacing(ctx, spacing);
  const w = ctx.measureText(str).width;
  setSpacing(ctx, 0);
  return w;
}

function spacedText(ctx, str, x, y, spacing) {
  setSpacing(ctx, spacing);
  ctx.fillText(str, x, y);
  setSpacing(ctx, 0);
}

function fitText(ctx, str, maxWidth) {
  let s = String(str);
  if (ctx.measureText(s).width <= maxWidth) return s;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

// ---------- limpeza de texto (a fonte não tem emoji nem letras "estilizadas") ----------
// Nomes: letras estilizadas viram letras normais (NFKC); emojis e símbolos que a fonte não tem saem,
// senão aparece um quadradinho vazio no lugar.
function cleanName(raw, fallback) {
  const cleaned = String(raw ?? "")
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\p{P}\p{Zs}\p{Sc}\p{Sm}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

// Texto da mensagem: emoji personalizado vira :nome:, menções viram @usuário / #canal / @cargo
function cleanForCard(text) {
  const original = String(text ?? "");
  const cleaned = original
    .replace(/<a?:(\w+):\d+>/g, ":$1:")
    .replace(/<@!?\d+>/g, "@usuário")
    .replace(/<@&\d+>/g, "@cargo")
    .replace(/<#\d+>/g, "#canal")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, "");
  if (!cleaned.trim() && original.trim()) return "(somente emoji ou símbolos)";
  return cleaned;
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

// 29/11/2026 · 21:25:35 (horário de Brasília)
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
  return `${get("day")}/${get("month")}/${get("year")} · ${get("hour")}:${get("minute")}:${get("second")}`;
}

function themeFor(label, forced) {
  const l = String(label ?? "").toLowerCase();
  const base = l.includes("apag") ? THEMES.delete : l.includes("edit") ? THEMES.edit : THEMES.other;
  return forced ? { ...base, accent: forced } : base;
}

function tagColor(heading, accent) {
  const h = String(heading ?? "").toLowerCase();
  if (h.startsWith("antes")) return BEFORE_COLOR;
  if (h.startsWith("depois")) return AFTER_COLOR;
  return accent;
}

// ---------- o card ----------
async function renderMessageCard(spec) {
  try {
    const { guild, channelName, label, boxes, ids } = spec;
    const { accent: A } = themeFor(label, spec.accent);

    const guildName = cleanName(guild?.name, "Servidor");
    const channel = cleanName(channelName, "canal");

    const [guildIcon, ...avatars] = await Promise.all([
      loadImageFromUrl(guild?.iconURL?.({ extension: "png", size: 128 })),
      ...boxes.map((b) => loadImageFromUrl(b.avatarUrl)),
    ]);

    // ----- medidas -----
    const HEAD_H = 56;
    const DIV_Y = PAD + HEAD_H + 26;
    const BOX_START = DIV_Y + 26;
    const BP = 26; // respiro interno do balão
    const AV_ROW = 56; // linha do avatar
    const IN_X = 20; // respiro lateral da área do texto
    const IN_Y = 16; // respiro vertical da área do texto
    const LINE_H = 31;
    const GAP = boxes.length > 1 ? 46 : 0;

    const probe = createCanvas(10, 10).getContext("2d");
    probe.font = `21px ${SANS}`;
    const textW = INNER_W - BP * 2 - IN_X * 2 - 4;

    const laid = boxes.map((b) => {
      const body = wrapText(probe, cleanForCard(b.content) || " ", textW, b.maxLines ?? 12);
      const insetH = IN_Y * 2 + 26 + (body.length - 1) * LINE_H;
      const noteH = b.note ? 14 + 34 : 0;
      return { body, insetH, height: BP + AV_ROW + 20 + insetH + noteH + BP };
    });
    const boxesH = laid.reduce((s, l) => s + l.height, 0) + GAP * (laid.length - 1);

    const COLS = 2;
    const CELL_H = 64;
    const CELL_GAP = 14;
    const rows = Math.ceil(ids.length / COLS);
    const FOOT_GAP = 30;
    const footH = rows * CELL_H + (rows - 1) * CELL_GAP;

    const H = BOX_START + boxesH + FOOT_GAP + footH + PAD;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    ctx.textBaseline = "alphabetic";

    // ----- fundo -----
    ctx.save();
    roundRect(ctx, 0, 0, W, H, 28);
    ctx.clip();

    ctx.fillStyle = "#0b0b0b";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    roundRect(ctx, 1, 1, W - 2, H - 2, 28);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // ----- topo: selo da ação -----
    const pillH = 38;
    const pillY = PAD + (HEAD_H - pillH) / 2;
    const pillText = String(label ?? "Log").toUpperCase();
    ctx.font = `15px ${MONO_BOLD}`;
    const pillTextW = spacedWidth(ctx, pillText, 2.5);
    const pillW = 22 + 10 + 12 + pillTextW + 22;
    ctx.fillStyle = A;
    roundRect(ctx, PAD, pillY, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = INK.dark;
    ctx.beginPath();
    ctx.arc(PAD + 22 + 5, pillY + pillH / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    spacedText(ctx, pillText, PAD + 22 + 10 + 12, pillY + pillH / 2 + 5, 2.5);

    // ----- topo: servidor e canal (à direita) -----
    const iconSize = 50;
    const iconCx = W - PAD - 28;
    const iconCy = PAD + HEAD_H / 2;
    circleImage(ctx, guildIcon, iconCx, iconCy, iconSize, A, guildName);
    ring(ctx, iconCx, iconCy, 28, A, 3);

    const rightX = iconCx - 28 - 18;
    const rightMax = INNER_W - pillW - 56 - 40;
    ctx.textAlign = "right";
    ctx.fillStyle = INK.white;
    ctx.font = `22px ${BOLD}`;
    ctx.fillText(fitText(ctx, guildName, rightMax), rightX, PAD + 25);
    ctx.fillStyle = A;
    ctx.font = `16px ${MONO}`;
    ctx.fillText(fitText(ctx, `#${channel}`, rightMax), rightX, PAD + 49);
    ctx.textAlign = "left";

    // ----- divisória tracejada -----
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.13)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PAD, DIV_Y);
    ctx.lineTo(W - PAD, DIV_Y);
    ctx.stroke();
    ctx.restore();

    // ----- balões de mensagem -----
    let y = BOX_START;
    boxes.forEach((b, i) => {
      const { body, insetH, height } = laid[i];
      const col = tagColor(b.heading, A);
      const bx = PAD;
      const bw = INNER_W;

      // vidro
      ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
      roundRect(ctx, bx, y, bw, height, 22);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // fio colorido no topo do balão
      ctx.save();
      roundRect(ctx, bx, y, bw, height, 22);
      ctx.clip();
      const hair = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      hair.addColorStop(0, col);
      hair.addColorStop(0.6, rgba(col, 0.15));
      hair.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = hair;
      ctx.fillRect(bx, y, bw, 3);
      ctx.restore();

      // avatar com anel
      const cx = bx + BP + 28;
      const cy = y + BP + 28;
      const author = cleanName(b.name, "Desconhecido");
      circleImage(ctx, avatars[i], cx, cy, 46, col, author);
      ring(ctx, cx, cy, 28, col, 3);

      // tag (ANTES / DEPOIS)
      let tagW = 0;
      if (b.heading) {
        const tag = String(b.heading).toUpperCase();
        ctx.font = `13px ${MONO_BOLD}`;
        tagW = spacedWidth(ctx, tag, 2.5) + 30;
        const tx = bx + bw - BP - tagW;
        ctx.fillStyle = rgba(col, 0.15);
        roundRect(ctx, tx, cy - 15, tagW, 30, 15);
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = col;
        spacedText(ctx, tag, tx + 15, cy + 5, 2.5);
      }

      // autor e data (empilhados)
      const nameX = cx + 28 + 18;
      ctx.fillStyle = INK.white;
      ctx.font = `22px ${BOLD}`;
      ctx.fillText(fitText(ctx, author, bw - BP * 2 - 56 - 18 - tagW - 24), nameX, cy - 3);
      ctx.fillStyle = INK.dim;
      ctx.font = `15px ${MONO}`;
      ctx.fillText(String(b.time ?? ""), nameX, cy + 21);

      // área embutida com o texto
      const ix = bx + BP;
      const iy = y + BP + AV_ROW + 20;
      const iw = bw - BP * 2;
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      roundRect(ctx, ix, iy, iw, insetH, 14);
      ctx.fill();
      ctx.save();
      roundRect(ctx, ix, iy, iw, insetH, 14);
      ctx.clip();
      ctx.fillStyle = col;
      ctx.fillRect(ix, iy, 4, insetH);
      ctx.restore();

      ctx.fillStyle = INK.text;
      ctx.font = `21px ${SANS}`;
      let ty = iy + IN_Y + 21;
      for (const line of body) {
        ctx.fillText(line, ix + IN_X + 4, ty);
        ty += LINE_H;
      }

      // nota (ex.: "2 anexo(s)")
      if (b.note) {
        const note = cleanForCard(b.note);
        ctx.font = `15px ${MONO}`;
        const nw = ctx.measureText(note).width + 40;
        const ny = iy + insetH + 14;
        ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
        roundRect(ctx, ix, ny, nw, 34, 17);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(ix + 18, ny + 17, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK.soft;
        ctx.fillText(note, ix + 32, ny + 22);
      }

      // conector até o próximo balão
      if (i < boxes.length - 1) {
        const top = y + height;
        const bottom = top + GAP;
        const mid = (top + bottom) / 2;
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, top);
        ctx.lineTo(cx, bottom);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = "#141414";
        ctx.beginPath();
        ctx.arc(cx, mid, 15, 0, Math.PI * 2);
        ctx.fill();
        ring(ctx, cx, mid, 15, A, 2);
        ctx.strokeStyle = A;
        ctx.lineWidth = 2.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(cx - 6, mid - 3);
        ctx.lineTo(cx, mid + 4);
        ctx.lineTo(cx + 6, mid - 3);
        ctx.stroke();
        ctx.lineCap = "butt";
      }

      y += height + GAP;
    });
    y -= GAP;

    // ----- IDs em células 2x2 -----
    y += FOOT_GAP;
    const cellW = (INNER_W - CELL_GAP) / COLS;
    ids.forEach(([idLabel, value], i) => {
      const x = PAD + (i % COLS) * (cellW + CELL_GAP);
      const cyy = y + Math.floor(i / COLS) * (CELL_H + CELL_GAP);

      ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
      roundRect(ctx, x, cyy, cellW, CELL_H, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.save();
      roundRect(ctx, x, cyy, cellW, CELL_H, 14);
      ctx.clip();
      ctx.fillStyle = A;
      ctx.fillRect(x, cyy, 4, CELL_H);
      ctx.restore();

      ctx.fillStyle = INK.dim;
      ctx.font = `12px ${MONO_BOLD}`;
      spacedText(ctx, String(idLabel).toUpperCase(), x + 22, cyy + 25, 2.2);
      ctx.fillStyle = INK.white;
      ctx.font = `18px ${MONO}`;
      ctx.fillText(String(value ?? "—"), x + 22, cyy + 50);
    });

    return await canvas.encode("png");
  } catch (err) {
    console.error("[LOGS] Não consegui montar o card da mensagem:", err.message);
    return null;
  }
}

module.exports = { renderMessageCard, formatCardTime };
