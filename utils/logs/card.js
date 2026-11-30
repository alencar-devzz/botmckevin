const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");

// Card (imagem) que acompanha os logs de mensagem apagada e editada.
//
// ESTILO "BANNER CINZA" (sem nenhuma cor e sem branco, só tons de cinza):
//   - formato de banner (1400px de largura), fundo cinza-escuro com cantos bem arredondados
//   - topo: "ORIGEM" com ícone, servidor, "›" e #canal; ícone grande do servidor à direita
//   - título em letras maiúsculas pequenas ("MENSAGEM EDITADA") logo abaixo
//   - editada: dois painéis lado a lado (ANTES | DEPOIS) | apagada: um painel largo
//   - IDs em 4 colunas embaixo, separados por uma linha fina
//   - avatares e ícones são convertidos para tons de cinza
//
// Se algo falhar (fonte, imagem, memória), renderMessageCard devolve null e o log sai só com o texto.
//
// spec = {
//   guild, channelName,
//   label,                        "Mensagem apagada" | "Mensagem editada"
//   by?,                          nome de quem apagou (chip ao lado do canal)
//   boxes: [{ heading?, name, altName?, avatarUrl, time, content, note?, maxLines? }],
//   ids: [["ID do usuário", "123"], ...],
// }

const W = 1400;
const PAD = 40;
const INNER_W = W - PAD * 2;

// Só tons de cinza (nada de branco puro)
const C = {
  bg: "#141414",
  panel: "#212121",
  chip: "#2c2c2c",
  line: "#2a2a2a",
  text: "#d8d8d8",
  textOld: "#8c8c8c",
  soft: "#b4b4b4",
  label: "#8a8a8a",
  dim: "#777777",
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

// ---------- utilidades de desenho ----------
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

// Imagem em tons de cinza dentro de um quadrado arredondado (avatar / ícone)
function grayImage(ctx, img, x, y, size, radius, initial) {
  ctx.save();
  roundRect(ctx, x, y, size, size, radius);
  ctx.clip();
  if (img) {
    // desenha numa tela separada, tira a cor pixel a pixel e só então aplica no card
    const tmp = createCanvas(size, size);
    const t = tmp.getContext("2d");
    t.drawImage(img, 0, 0, size, size);
    const data = t.getImageData(0, 0, size, size);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const g = Math.round(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114);
      px[i] = px[i + 1] = px[i + 2] = g;
    }
    t.putImageData(data, 0, 0);
    ctx.drawImage(tmp, x, y);
  } else {
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = C.soft;
    ctx.font = `${Math.round(size * 0.46)}px ${BOLD}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(String(initial || "?").slice(0, 1).toUpperCase(), x + size / 2, y + size * 0.66);
  }
  ctx.restore();
  ctx.textAlign = "left";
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
    .replace(/[\p{Extended_Pictographic}️‍⃣]/gu, "");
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

// ---------- o card ----------
function panelLabel(heading, label) {
  const h = String(heading ?? "");
  if (h) return h.toUpperCase();
  return String(label ?? "").toLowerCase().includes("apag") ? "CONTEÚDO APAGADO" : "MENSAGEM";
}

async function renderMessageCard(spec) {
  try {
    const { guild, channelName, label, boxes, ids } = spec;

    const guildName = cleanName(guild?.name, "Servidor");
    const channel = cleanName(channelName, "canal");
    const byName = spec.by ? cleanName(spec.by, "") : "";

    const [guildIcon, ...avatars] = await Promise.all([
      loadImageFromUrl(guild?.iconURL?.({ extension: "png", size: 128 })),
      ...boxes.map((b) => loadImageFromUrl(b.avatarUrl)),
    ]);

    // ----- medidas -----
    const TITLE_Y = PAD + 112; // linha do título (baseline)
    const PANELS_Y = TITLE_Y + 24;
    const PP = 28; // respiro interno do painel
    const AV = 48; // avatar
    const LINE_H = 35;
    const GAP = 28;
    const panelW = (INNER_W - GAP * (boxes.length - 1)) / boxes.length;
    const textW = panelW - PP * 2;

    const probe = createCanvas(10, 10).getContext("2d");
    probe.font = `24px ${SANS}`;

    const laid = boxes.map((b) => {
      const body = wrapText(probe, cleanForCard(b.content) || " ", textW, b.maxLines ?? (boxes.length > 1 ? 7 : 8));
      const textH = body.length * LINE_H;
      const noteH = b.note ? 14 + 36 : 0;
      return { body, textH, height: PP + 18 + 16 + AV + 18 + textH + noteH + PP };
    });
    const panelH = Math.max(176, ...laid.map((l) => l.height)); // todos do mesmo tamanho

    const COLS = Math.min(Math.max(ids.length, 1), 4);
    const colW = INNER_W / COLS;
    const rows = Math.ceil(ids.length / COLS);
    const ROW_H = 66;
    const RULE_Y = PANELS_Y + panelH + 30;
    const IDS_Y = RULE_Y + 30;

    const H = IDS_Y + rows * ROW_H + PAD - 14;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    ctx.textBaseline = "alphabetic";

    // ----- fundo -----
    ctx.save();
    roundRect(ctx, 0, 0, W, H, 38);
    ctx.clip();
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // ----- topo: ORIGEM  [ícone] servidor › # canal  (+ POR fulano) -----
    ctx.fillStyle = C.label;
    ctx.font = `15px ${BOLD}`;
    spacedText(ctx, "ORIGEM", PAD, PAD + 14, 2);

    const rowY = PAD + 52; // centro da linha
    grayImage(ctx, guildIcon, PAD, rowY - 18, 36, 18, guildName); // círculo (raio = metade)
    ctx.fillStyle = C.text;
    ctx.font = `28px ${BOLD}`;
    const gName = fitText(ctx, guildName, 460);
    ctx.fillText(gName, PAD + 50, rowY + 10);
    let cx = PAD + 50 + ctx.measureText(gName).width + 18;

    ctx.fillStyle = C.dim;
    ctx.font = `24px ${SANS}`;
    ctx.fillText("›", cx, rowY + 9);
    cx += 30;

    const drawChip = (text, font, fill, color) => {
      ctx.font = font;
      const tw = ctx.measureText(text).width;
      const cw = tw + 30;
      roundRect(ctx, cx, rowY - 20, cw, 40, 12);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillText(text, cx + 15, rowY + 7);
      cx += cw + 12;
    };
    drawChip(`# ${fitText(ctx, channel, 320)}`, `22px ${BOLD}`, C.chip, C.soft);
    if (byName) drawChip(`POR ${fitText(ctx, byName, 260)}`, `19px ${BOLD}`, C.chip, C.textOld);

    // ícone grande do servidor (canto direito)
    grayImage(ctx, guildIcon, W - PAD - 76, PAD, 76, 24, guildName);

    // título
    ctx.fillStyle = C.label;
    ctx.font = `17px ${BOLD}`;
    spacedText(ctx, String(label ?? "Log").toUpperCase(), PAD, TITLE_Y, 2.2);

    // ----- painéis -----
    boxes.forEach((b, i) => {
      const { body, textH } = laid[i];
      const px = PAD + i * (panelW + GAP);
      const py = PANELS_Y;
      const isOld = String(b.heading ?? "").toLowerCase().startsWith("antes");

      roundRect(ctx, px, py, panelW, panelH, 24);
      ctx.fillStyle = C.panel;
      ctx.fill();

      // rótulo do painel (ANTES / DEPOIS / CONTEÚDO APAGADO)
      ctx.fillStyle = C.label;
      ctx.font = `15px ${BOLD}`;
      spacedText(ctx, panelLabel(b.heading, label), px + PP, py + PP + 12, 2);

      // avatar redondo + nome + data na mesma linha
      const author = cleanName(b.name, cleanName(b.altName, "Desconhecido"));
      const ay = py + PP + 18 + 16;
      grayImage(ctx, avatars[i], px + PP, ay, AV, AV / 2, author);
      const nameX = px + PP + AV + 16;
      ctx.fillStyle = isOld ? C.soft : C.text;
      ctx.font = `23px ${BOLD}`;
      const nm = fitText(ctx, author, panelW - PP * 2 - AV - 16 - 200);
      ctx.fillText(nm, nameX, ay + 31);
      const nmW = ctx.measureText(nm).width;
      ctx.fillStyle = C.dim;
      ctx.font = `18px ${SANS}`;
      const when = [b.timeLabel, b.time].filter(Boolean).join(" · ");
      ctx.fillText(fitText(ctx, when, panelW - PP * 2 - AV - 16 - nmW - 18), nameX + nmW + 16, ay + 31);

      // texto
      const ty0 = ay + AV + 18;
      ctx.fillStyle = isOld ? C.textOld : C.text;
      ctx.font = `24px ${SANS}`;
      let ty = ty0 + 25;
      for (const line of body) {
        ctx.fillText(line, px + PP, ty);
        ty += LINE_H;
      }

      // nota (ex.: "2 anexo(s)")
      if (b.note) {
        const note = cleanForCard(b.note);
        ctx.font = `17px ${SANS}`;
        const nw = ctx.measureText(note).width + 30;
        const ny = ty0 + textH + 14;
        roundRect(ctx, px + PP, ny, nw, 36, 12);
        ctx.fillStyle = C.chip;
        ctx.fill();
        ctx.fillStyle = C.soft;
        ctx.fillText(note, px + PP + 15, ny + 24);
      }
    });

    // seta entre ANTES e DEPOIS
    if (boxes.length > 1) {
      const mx = PAD + panelW + GAP / 2;
      const my = PANELS_Y + panelH / 2;
      ctx.fillStyle = C.chip;
      ctx.beginPath();
      ctx.arc(mx, my, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = C.bg;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = C.soft;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(mx - 8, my);
      ctx.lineTo(mx + 8, my);
      ctx.moveTo(mx + 2, my - 7);
      ctx.lineTo(mx + 9, my);
      ctx.lineTo(mx + 2, my + 7);
      ctx.stroke();
      ctx.lineCap = "butt";
    }

    // ----- linha fina + IDs em colunas -----
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, RULE_Y, INNER_W, 1.5);
    ids.forEach(([idLabel, value], i) => {
      const x = PAD + (i % COLS) * colW;
      const y = IDS_Y + Math.floor(i / COLS) * ROW_H;
      ctx.fillStyle = C.label;
      ctx.font = `15px ${BOLD}`;
      spacedText(ctx, fitText(ctx, String(idLabel).toUpperCase(), colW - 30), x, y + 14, 1.6);
      ctx.fillStyle = C.text;
      ctx.font = `22px ${MONO}`;
      ctx.fillText(fitText(ctx, String(value ?? "—"), colW - 24), x, y + 46);
    });

    return await canvas.encode("png");
  } catch (err) {
    console.error("[LOGS] Não consegui montar o card da mensagem:", err.message);
    return null;
  }
}

module.exports = { renderMessageCard, formatCardTime };
