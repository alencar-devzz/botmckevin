// Baixa imagem/GIF/link e deixa no formato que o Discord aceita como figurinha (PNG/APNG/GIF, 320px, 512 KiB).
const dns = require("node:dns/promises");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const { MAX_FILE_BYTES, detectType } = require("./stickers");

const MAX_DOWNLOAD = 8 * 1024 * 1024;
const PRIVATE = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::|fc|fd|fe80)/i;
const fail = (message) => new Error(message);

// Só endereços públicos: um link no chat não pode fazer o bot acessar a rede interna
async function safeFetch(url, hops = 0) {
  const target = new URL(url);
  if (target.protocol !== "https:") throw fail("o link precisa ser https");
  const addresses = await dns.lookup(target.hostname, { all: true });
  if (addresses.some((a) => PRIVATE.test(a.address))) throw fail("link não permitido");
  const res = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
  const next = res.headers.get("location");
  if (next && hops < 3) return safeFetch(new URL(next, target).href, hops + 1);
  if (!res.ok) throw fail("não consegui baixar o arquivo");
  if (Number(res.headers.get("content-length")) > MAX_DOWNLOAD) throw fail("arquivo grande demais");
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_DOWNLOAD) throw fail("arquivo grande demais");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function prepare(url) {
  const buffer = await safeFetch(url);
  const type = detectType(buffer);
  const small = buffer.length <= MAX_FILE_BYTES;
  if (type?.ext === "gif") {
    if (small) return { buffer, adjusted: false };
    throw fail("GIF acima de 512 KiB");
  }
  if (type?.ext === "png" && small && buffer.readUInt32BE(16) <= 320 && buffer.readUInt32BE(20) <= 320) {
    return { buffer, adjusted: false };
  }
  const image = await loadImage(buffer).catch(() => {
    throw fail("o link ou arquivo não é uma imagem");
  });
  for (const side of [320, 240, 160]) {
    const canvas = createCanvas(side, side);
    const scale = Math.min(side / image.width, side / image.height);
    const [w, h] = [image.width * scale, image.height * scale];
    canvas.getContext("2d").drawImage(image, (side - w) / 2, (side - h) / 2, w, h);
    const out = canvas.toBuffer("image/png");
    if (out.length <= MAX_FILE_BYTES) return { buffer: out, adjusted: true };
  }
  throw fail("não consegui reduzir a imagem para 512 KiB");
}

module.exports = { prepare, safeFetch };
