const { AuditLogEvent, PermissionsBitField } = require("discord.js");
const { activeCategory, deliver } = require("./send");
const { findAudit } = require("./audit");
const { add, listLimited } = require("./batch");
const { code, roleChip, executorChip, permName, field, group } = require("./format");
const { aboveBot, isBotRole } = require("./botRole");

const skipByBot = (cfg, entry) => Boolean(cfg.ignoreBots && entry?.executor?.bot);

// Procura o executor: pelo cargo quando é um só; pela ação mais recente quando são vários
const lookup = (guild, type, items) =>
  findAudit(guild, type, items.length === 1 ? items[0].id : null, { maxAge: 40000 });

function permissionNames(bitfield) {
  const value = BigInt(bitfield);
  return Object.entries(PermissionsBitField.Flags)
    .filter(([, bit]) => value & bit)
    .map(([name]) => name);
}

// ---------- criados / excluídos ----------
async function flushCreateDelete(guild, cfg, items, { created }) {
  const entry = await lookup(guild, created ? AuditLogEvent.RoleCreate : AuditLogEvent.RoleDelete, items);
  if (skipByBot(cfg, entry)) return;

  if (items.length === 1) {
    const i = items[0];
    return deliver(guild, cfg, {
      title: created ? "Cargo criado" : "Cargo excluído",
      items: [
        group("Cargo", [created ? roleChip(i) : code(`${i.name} (${i.id})`)]),
        field("Por", executorChip(entry)),
      ],
    });
  }

  const lines = items.map((i) => (created ? `<@&${i.id}> ${code(i.name)}` : code(i.name)));
  return deliver(guild, cfg, {
    title: created ? "Cargos criados" : "Cargos excluídos",
    items: [group(`Cargos (${items.length})`, listLimited(lines, 20)), field("Por", executorChip(entry))],
  });
}

// ---------- editados ----------
// Linhas do bloco "Alterações": o que mudou + permissões adicionadas e removidas
function changeNodes(i, limit = 12) {
  const nodes = [...i.changes];
  if (i.addedPerms.length) nodes.push(field("Permissões adicionadas", i.addedPerms.slice(0, limit).map((p) => code(permName(p))).join(" ")));
  if (i.removedPerms.length) nodes.push(field("Permissões removidas", i.removedPerms.slice(0, limit).map((p) => code(permName(p))).join(" ")));
  return nodes;
}

async function flushUpdate(guild, cfg, items) {
  const entry = await lookup(guild, AuditLogEvent.RoleUpdate, items);
  if (skipByBot(cfg, entry)) return;

  if (items.length === 1) {
    const i = items[0];
    return deliver(guild, cfg, {
      title: "Cargo editado",
      items: [
        group("Cargo", [roleChip(i)]),
        group("Alterações", changeNodes(i)),
        field("Por", executorChip(entry)),
      ],
    });
  }

  // Um bloco compacto por cargo (limitado)
  const nodes = items.slice(0, 6).map((i) => group(`<@&${i.id}>`, changeNodes(i, 6).slice(0, 5)));
  if (items.length > 6) nodes.push(field("Outros cargos", code(`${items.length - 6} editado(s)`)));
  nodes.push(field("Por", executorChip(entry)));

  return deliver(guild, cfg, { title: "Cargos editados", items: nodes });
}

module.exports = [
  {
    name: "roleCreate",
    async execute(role) {
      const { guild } = role;
      if (aboveBot(guild, role) || isBotRole(role)) return; // cargo de bot que entrou: log em Logs de bots
      const cfg = await activeCategory(guild, "cargos");
      if (!cfg) return;
      add(`rcreate:${guild.id}`, { id: role.id, name: role.name }, (items) =>
        flushCreateDelete(guild, cfg, items, { created: true })
      );
    },
  },

  {
    name: "roleDelete",
    async execute(role) {
      const { guild } = role;
      if (aboveBot(guild, role) || isBotRole(role)) return; // cargo de bot que saiu
      const cfg = await activeCategory(guild, "cargos");
      if (!cfg) return;
      add(`rdelete:${guild.id}`, { id: role.id, name: role.name }, (items) =>
        flushCreateDelete(guild, cfg, items, { created: false })
      );
    },
  },

  {
    name: "roleUpdate",
    async execute(oldRole, newRole) {
      const { guild } = newRole;
      if (aboveBot(guild, newRole)) return;

      const changes = [];
      const push = (label, a, b) => {
        if (a !== b) changes.push(`**${label}:** ${code(a)} → ${code(b)}`);
      };
      push("Nome", oldRole.name, newRole.name);
      push("Cor", oldRole.hexColor, newRole.hexColor);
      push("Exibir separado", oldRole.hoist ? "Sim" : "Não", newRole.hoist ? "Sim" : "Não");
      push("Mencionável", oldRole.mentionable ? "Sim" : "Não", newRole.mentionable ? "Sim" : "Não");

      const before = permissionNames(oldRole.permissions.bitfield);
      const after = permissionNames(newRole.permissions.bitfield);
      const addedPerms = after.filter((p) => !before.includes(p));
      const removedPerms = before.filter((p) => !after.includes(p));

      if (!changes.length && !addedPerms.length && !removedPerms.length) return; // só mudou a posição

      const cfg = await activeCategory(guild, "cargos");
      if (!cfg) return;

      add(`rupdate:${guild.id}`, { id: newRole.id, name: newRole.name, changes, addedPerms, removedPerms }, (items) =>
        flushUpdate(guild, cfg, items)
      );
    },
  },
];
