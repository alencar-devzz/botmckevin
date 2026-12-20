const zlib = require("zlib");

// Bolinhas coloridas do select de cor. São "emojis do aplicativo": o bot cria uma vez (e reaproveita nas próximas),
// então funcionam em qualquer servidor. Se não der para criar, o select aparece normal, só sem a bolinha.
const cache = new Map(); // chave da cor -> { id, name }
const emojiOf = (key) => cache.get(key);

// ----- PNG simples (círculo com borda suave), sem dependências -----
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

// fill: "#RRGGBB" ou null (círculo vazio) · ring: cor da borda ou null
function circlePng(fill, ring, size = 64) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const f = fill ? rgb(fill) : null;
  const r = ring ? rgb(ring) : null;
  const radius = size / 2 - 2;
  const border = 3.5;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
      const edge = Math.max(0, Math.min(1, radius + 0.5 - d)); // suaviza a borda de fora
      const inRing = r && d > radius - border;
      const color = inRing ? r : f;
      const alpha = color ? edge : 0;
      const at = row + 1 + x * 4;
      if (color) {
        raw[at] = color[0];
        raw[at + 1] = color[1];
        raw[at + 2] = color[2];
        raw[at + 3] = Math.round(alpha * 255);
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8 bits
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Cria o que faltar e guarda no cache. Chamado uma vez quando o bot liga.
async function ensureColorEmojis(client) {
  const { PALETTE, NONE } = require("./palette");
  const app = client.application;
  if (!app?.emojis) return 0;

  const existing = await app.emojis.fetch();
  const wanted = [
    { key: NONE, fill: null, ring: "#9AA0A6" },
    ...PALETTE.map((c) => ({
      key: c.key,
      fill: c.hex,
      ring: c.key === "preto" ? "#8A8A8A" : null, // o preto ganha borda para aparecer no fundo escuro
    })),
  ];

  for (const item of wanted) {
    const name = `mc_${item.key}`;
    let found = existing.find((e) => e.name === name);
    if (!found) {
      found = await app.emojis.create({ attachment: circlePng(item.fill, item.ring), name }).catch((err) => {
        console.warn(`[CORES] Não consegui criar o emoji ${name}: ${err?.message ?? err}`);
        return null;
      });
    }
    if (found) cache.set(item.key, { id: found.id, name: found.name });
  }
  return cache.size;
}

module.exports = { emojiOf, ensureColorEmojis, circlePng };
