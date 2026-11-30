const { MessageFlags } = require("discord.js");
const { buildLogComponents } = require("../logs/render");
const { userChip, channelChip, inlineText, code, field, group } = require("../logs/format");
const { recordIncident } = require("./incidents");

// Log padrão de TODOS os módulos de proteção do Anti-Raid, no mesmo estilo dos outros logs (sem cor):
//
//   ## Sistema — Ação                                   [avatar de quem fez]
//   • Autor:
//      ◦ @menção `nome (id)`
//   • Detalhes:
//      ◦ Canal: #canal `nome`
//      ◦ Sistema: `Anti-link`
//      ◦ Campo: valor ...
//   • Conteúdo: `texto`           (só quando houver texto para mostrar)
//   ───────────────
//   servidor · data
//
// Uso:
//   sendModuleAlert(guild, cfg, canalId, {
//     system: "Anti-spam",            nome do sistema (vira o início do título e a linha "Sistema")
//     action: "Spam detectado",       o que aconteceu (vira o fim do título)
//     author: user | "id",            quem fez (opcional). Aparece no topo e dá o avatar da miniatura
//     authorLabel: "Autor",           rótulo da linha de quem fez (Autor, Bot, Conta...)
//     channel: canal | "id",          canal onde aconteceu (opcional)
//     fields: [["Campo", "valor"], "linha solta"],
//     content: "texto",               mostrado num bloco de código (opcional)
//   })
// channelId vazio = usa o canal de alertas do núcleo.
async function resolveUser(guild, author) {
  if (!author) return null;
  if (typeof author === "object") return author;
  return guild.client.users.cache.get(author) ?? (await guild.client.users.fetch(author).catch(() => null));
}

function channelNode(guild, channel) {
  if (!channel) return null;
  const found = typeof channel === "object" ? channel : guild.channels.cache.get(channel);
  return field("Canal", found ? channelChip(found) : `<#${channel}> ${code(channel)}`);
}

// ["Campo", "valor"] vira "Campo: valor"; valor com várias linhas vira sub-itens; texto solto vira item
function fieldNode(f) {
  if (!Array.isArray(f)) return String(f);
  const [label, value] = f;
  const text = String(value ?? "");
  return text.includes("\n") ? group(label, text.split("\n").filter(Boolean)) : field(label, text);
}

// "**Autor**  valor" (formato antigo) -> "**Autor:** valor"
const toField = (line) => String(line).replace(/^\*\*(.+?)\*\*\s{2,}/, "**$1:** ");

async function sendModuleAlert(guild, cfg, channelId, spec) {
  // Todo alerta entra no histórico de incidentes, mesmo sem canal de alertas definido
  recordIncident(guild, spec);

  const id = channelId || cfg.core.alertChannelId;
  const target = id ? guild.channels.cache.get(id) : null;
  if (!target?.isTextBased()) return;

  const { system, action, authorLabel = "Autor", fields = [], content } = spec;

  // formato antigo (title + groups/lines) continua funcionando
  let title = spec.title;
  let items;
  let thumbnail = spec.thumbnail;

  if (!title) {
    title = `${system} — ${action}`;
    const user = await resolveUser(guild, spec.author);

    items = [];
    if (user || spec.author) {
      items.push(group(authorLabel, [user ? userChip(user) : `<@${spec.author}> ${code(spec.author)}`]));
    }
    items.push(group("Detalhes", [channelNode(guild, spec.channel), field("Sistema", code(system)), ...fields.map(fieldNode)]));
    if (content !== undefined) items.push(field("Conteúdo", code(inlineText(content) || "(vazio)")));

    // miniatura: avatar de quem fez; sem pessoa, o ícone do servidor
    thumbnail =
      thumbnail ??
      user?.displayAvatarURL() ??
      guild.iconURL() ??
      guild.client.user.displayAvatarURL();
  } else {
    items = (spec.groups ? spec.groups.flat() : (spec.lines ?? [])).map(toField);
  }

  await target
    .send({
      components: buildLogComponents({ guild, title, thumbnail, items }),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    })
    .catch(() => {});
}

module.exports = { sendModuleAlert, code };
