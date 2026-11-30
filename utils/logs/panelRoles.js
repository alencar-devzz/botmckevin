// Log dos cargos dados/removidos pelo painel do n!groles.
// Tudo o que o mesmo staff fizer na mesma pessoa (em sequência) sai numa única embed:
//  - só adicionados  -> embed com os adicionados
//  - só removidos    -> embed com os removidos
//  - os dois         -> uma embed com os adicionados e os removidos
const { activeCategory, deliver } = require("./send");
const { add } = require("./batch");
const { userChip, roleMentions, field, group } = require("./format");

// O staff clica um cargo por vez, então espera mais que o padrão antes de enviar
const WINDOW = 12_000; // sem novas ações por esse tempo -> envia
const MAX_WAIT = 90_000; // limite total de espera

// Mantém um registro por cargo e tipo; se a pessoa clicar de novo no mesmo cargo/tipo, não repete
function unique(items, kind) {
  const seen = new Set();
  return items.filter((i) => {
    if (i.kind !== kind || seen.has(i.role.id)) return false;
    seen.add(i.role.id);
    return true;
  });
}

async function flush(guild, cfg, target, executor, items) {
  const added = unique(items, "add");
  const removed = unique(items, "rem");
  if (!added.length && !removed.length) return;

  let title;
  if (added.length && removed.length) title = "Cargos alterados pelo painel";
  else if (added.length) title = "Cargo adicionado pelo painel";
  else title = "Cargo removido pelo painel";

  return deliver(guild, cfg, {
    title,
    thumbnail: target.displayAvatarURL(),
    items: [
      group("Membro", [userChip(target.user)]),
      added.length && field("Cargos adicionados", roleMentions(added.slice(0, 20).map((i) => i.role))),
      removed.length && field("Cargos removidos", roleMentions(removed.slice(0, 20).map((i) => i.role))),
      field("Por", userChip(executor.user ?? executor)),
    ],
  });
}

// kind: "add" | "rem"
async function logPanelRoleChange({ guild, executor, target, role, kind }) {
  const cfg = await activeCategory(guild, "cargos");
  if (!cfg) return;

  add(
    `groles:${guild.id}:${executor.id}:${target.id}`,
    { kind, role: { id: role.id, name: role.name } },
    (items) => flush(guild, cfg, target, executor, items),
    { window: WINDOW, maxWait: MAX_WAIT }
  );
}

module.exports = { logPanelRoleChange };
