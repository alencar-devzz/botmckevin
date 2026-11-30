const { AuditLogEvent } = require("discord.js");
const { activeCategory, deliver } = require("./send");
const { findAudit } = require("./audit");
const { add, listLimited } = require("./batch");
const {
  code,
  channelChip,
  deletedChannelChip,
  executorChip,
  channelTypeName,
  diffOverwrites,
  field,
  group,
} = require("./format");
const { consumeChannelCreate, consumeChannelDelete } = require("./suppress");

const categoryName = (channel) => channel.parent?.name ?? "Nenhuma";

// Ignora quando o executor é bot e a categoria pede isso
const skipByBot = (cfg, entry) => Boolean(cfg.ignoreBots && entry?.executor?.bot);

// Procura o executor: pelo canal quando é um só; pela ação mais recente quando são vários
const lookup = (guild, types, items) =>
  findAudit(guild, types, items.length === 1 ? items[0].id : null, { maxAge: 40000 });

const typeSummary = (items) => {
  const counts = {};
  for (const i of items) counts[i.typeName] = (counts[i.typeName] ?? 0) + 1;
  return Object.entries(counts)
    .map(([name, n]) => `${code(name)} ×${n}`)
    .join(" · ");
};

// Canal: chip, tipo e (se tiver) a categoria
const channelInfo = (chip, i) => group("Canal", [chip, field("Tipo", i.typeName), i.parent !== "Nenhuma" && field("Categoria", i.parent)]);

// ---------- criados / excluídos (um log só por rajada) ----------
async function flushCreateDelete(guild, cfg, items, { created }) {
  const entry = await lookup(guild, created ? AuditLogEvent.ChannelCreate : AuditLogEvent.ChannelDelete, items);
  if (skipByBot(cfg, entry)) return;

  if (items.length === 1) {
    const i = items[0];
    return deliver(guild, cfg, {
      title: created ? "Canal criado" : "Canal excluído",
      items: [
        channelInfo(created ? channelChip(i.channel, true) : deletedChannelChip(i.name, i.id), i),
        field("Por", executorChip(entry)),
      ],
    });
  }

  const lines = items.map((i) =>
    created ? `<#${i.id}> ${code(i.name)} · ${i.typeName}` : `${deletedChannelChip(i.name, i.id)} · ${i.typeName}`
  );
  return deliver(guild, cfg, {
    title: created ? "Canais criados" : "Canais excluídos",
    items: [
      group(`Canais (${items.length})`, listLimited(lines, 20)),
      field("Tipos", typeSummary(items)),
      field("Por", executorChip(entry)),
    ],
  });
}

// ---------- editados (categoria sincronizada gera um evento por canal filho) ----------
const UPDATE_TYPES = [
  AuditLogEvent.ChannelUpdate,
  AuditLogEvent.ChannelOverwriteCreate,
  AuditLogEvent.ChannelOverwriteUpdate,
  AuditLogEvent.ChannelOverwriteDelete,
];

// Linhas do bloco "Alterações": o que mudou + quem teve as permissões alteradas
function changeNodes(item) {
  const nodes = [...item.changes.slice(0, 8)];
  if (item.permGroups.length) {
    const who = item.permGroups.slice(0, 10).map((g) => g.who);
    nodes.push(field("Permissões alteradas", who.join(", ") + (item.permGroups.length > 10 ? " …" : "")));
  }
  return nodes;
}

async function flushUpdate(guild, cfg, items) {
  const entry = await lookup(guild, UPDATE_TYPES, items);
  if (skipByBot(cfg, entry)) return;

  if (items.length === 1) {
    const i = items[0];
    return deliver(guild, cfg, {
      title: "Canal editado",
      items: [
        group("Canal", [channelChip(i.channel, true), field("Tipo", i.typeName)]),
        group("Alterações", changeNodes(i)),
        field("Por", executorChip(entry)),
      ],
    });
  }

  // Junta canais que sofreram exatamente a mesma alteração (ex: categoria sincronizada)
  const bySignature = new Map();
  for (const i of items) {
    const sig = JSON.stringify([i.changes, i.permGroups]);
    if (!bySignature.has(sig)) bySignature.set(sig, []);
    bySignature.get(sig).push(i);
  }

  const nodes = [];
  let shown = 0;
  for (const list of bySignature.values()) {
    if (shown >= 3) break;
    shown++;
    const ids = [...new Set(list.map((i) => i.id))];
    nodes.push(
      group(`Canais (${ids.length})`, [ids.slice(0, 15).map((id) => `<#${id}>`).join(", ") + (ids.length > 15 ? ` … +${ids.length - 15}` : "")])
    );
    nodes.push(group("Alterações", changeNodes(list[0])));
  }
  if (bySignature.size > shown) nodes.push(field("Outras alterações", code(`${bySignature.size - shown} tipo(s)`)));
  nodes.push(field("Por", executorChip(entry)));

  return deliver(guild, cfg, { title: "Canais editados", items: nodes });
}

module.exports = [
  {
    name: "channelCreate",
    async execute(channel) {
      const guild = channel.guild;
      if (!guild) return;
      if (consumeChannelCreate(channel)) return; // recriado pelo nnuke: o comando envia o próprio log
      const cfg = await activeCategory(guild, "canais");
      if (!cfg) return;

      add(
        `chcreate:${guild.id}`,
        {
          id: channel.id,
          name: channel.name,
          channel,
          typeName: channelTypeName(channel.type),
          parent: categoryName(channel),
        },
        (items) => flushCreateDelete(guild, cfg, items, { created: true })
      );
    },
  },

  {
    name: "channelDelete",
    async execute(channel) {
      const guild = channel.guild;
      if (!guild) return;
      if (consumeChannelDelete(channel.id)) return; // recriado pelo nnuke: o comando envia o próprio log
      const cfg = await activeCategory(guild, "canais");
      if (!cfg) return;

      add(
        `chdelete:${guild.id}`,
        {
          id: channel.id,
          name: channel.name,
          typeName: channelTypeName(channel.type),
          parent: categoryName(channel),
        },
        (items) => flushCreateDelete(guild, cfg, items, { created: false })
      );
    },
  },

  {
    name: "channelUpdate",
    async execute(oldChannel, newChannel) {
      const guild = newChannel.guild;
      if (!guild) return;

      // ----- o que mudou -----
      const changes = [];
      const push = (label, a, b) => {
        if (a !== b) changes.push(`**${label}:** ${code(a ?? "Nenhum")} → ${code(b ?? "Nenhum")}`);
      };
      push("Nome", oldChannel.name, newChannel.name);
      push("Tópico", oldChannel.topic, newChannel.topic);
      push("Categoria", oldChannel.parent?.name, newChannel.parent?.name);
      if (oldChannel.nsfw !== newChannel.nsfw) {
        push("NSFW", oldChannel.nsfw ? "Sim" : "Não", newChannel.nsfw ? "Sim" : "Não");
      }
      push("Modo lento", oldChannel.rateLimitPerUser, newChannel.rateLimitPerUser);
      push("Taxa de bits", oldChannel.bitrate, newChannel.bitrate);
      push("Limite de usuários", oldChannel.userLimit, newChannel.userLimit);

      const permGroups = diffOverwrites(oldChannel, newChannel);
      if (!changes.length && !permGroups.length) return; // só mudou a posição

      const cfg = await activeCategory(guild, "canais");
      if (!cfg) return;

      add(
        `chupdate:${guild.id}`,
        {
          id: newChannel.id,
          channel: newChannel,
          typeName: channelTypeName(newChannel.type),
          parent: categoryName(newChannel),
          changes,
          permGroups,
        },
        (items) => flushUpdate(guild, cfg, items)
      );
    },
  },
];
