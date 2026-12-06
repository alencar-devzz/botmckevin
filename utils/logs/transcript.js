const { AttachmentBuilder } = require("discord.js");
const { formatDateTime } = require("./format");

// Arquivo .txt com o conteúdo das mensagens apagadas (limpezas e apagamentos em massa).
// entries: [{ author, authorId, createdAt, content, attachments: [url], channel? }]
function buildTranscript(entries, name = "mensagens.txt") {
  const sorted = [...entries].sort((a, b) => new Date(a.createdAt ?? 0) - new Date(b.createdAt ?? 0));
  const blocks = sorted.map((e) => {
    const when = e.createdAt ? formatDateTime(new Date(e.createdAt)) : "data desconhecida";
    const who = `${e.author ?? "Desconhecido"}${e.authorId ? ` (${e.authorId})` : ""}`;
    const body = e.content?.trim() ? e.content : "(sem texto)";
    const files = e.attachments?.length ? `\n  Anexos: ${e.attachments.join(", ")}` : "";
    const where = e.channel ? ` em #${e.channel}` : "";
    return `[${when}] ${who}${where}\n  ${body.replace(/\n/g, "\n  ")}${files}`;
  });
  return new AttachmentBuilder(Buffer.from(blocks.join("\n\n") || "(nenhuma mensagem)", "utf8"), { name });
}

module.exports = { buildTranscript };
