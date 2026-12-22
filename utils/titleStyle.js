// Estilo dos títulos dos painéis:
//   ## Título
//   - primeira linha
//       - demais linhas
// Sem emojis no título; só o subtítulo leva o emoji de lista. Só vale para telas dos sistemas: mensagens
// escritas pelo usuário (criador de mensagens, portaria, bump, painéis públicos) não mudam.
const PANEL = /^(acc_|apar_|ar:|ausentes_|autoroles_|back_|booster_|bp_(?!verify)|bumpcfg_|cat:|chcfg_|clcfg_|dmm:|dup:|emj:|fig:|grl_|help:|invcfg_|logs_|main_|menu_|met:|mod_|msg:(?!deco:|pv:|r:)|nukecfg_|page:|pcall_|pcfg_|port_|regras_|rmcfg_|sptcfg_|sr:|tcfg_|tp_(?!verify)|tstaff_|uba:)/;
const HEADING = /^#{1,3} /;
const EMOJI = /<a?:\w+:\d+>|[\p{Extended_Pictographic}\uFE0F]/gu;

// Emoji do subtítulo (a primeira linha abaixo de cada título)
const LIST = "<:liste:1584409778321629324>";

// Telas do /menu que não vinham com o caminho: entra "-# Painel › ..." abaixo do título
const CRUMBS = [
  [/^cat:/, []],
  [/^ar:/, ["Moderação", "Sistema de proteção"]],
  [/^sr:(?!leave)/, ["Outros", "Sorteios"]],
];

const has = (node, re) =>
  Boolean(node) &&
  (re.test(node.custom_id ?? "") ||
    [...(node.components ?? []), ...(node.items ?? []), node.accessory].some((child) => has(child, re)));

function addCrumb(content, trail) {
  const [title, ...rest] = content.split("\n");
  if (rest.some((l) => l.startsWith("-# ") && (l.includes("›") || l === "-# **Painel**"))) return content;
  const name = title.replace(HEADING, "").trim();
  const path = trail[trail.length - 1] === name ? trail.slice(0, -1) : trail;
  return [title, `-# Painel › ${[...path, `**${name}**`].join(" › ")}`, ...rest].join("\n");
}

const isPanel = (node) =>
  PANEL.test(node?.custom_id ?? "") || (node?.components ?? []).some(isPanel) || isPanel_(node?.accessory);
const isPanel_ = (node) => Boolean(node) && isPanel(node);

const plain = (line) => line.replace(EMOJI, "").replace(/ {2,}/g, " ").replace(/^(#{1,3}|-#) +/, "$1 ").trimEnd();

function format(content, first) {
  const [head, ...rest] = content.split("\n");
  let title = plain(head);
  if (first) title = title.replace(HEADING, "## ");
  const out = [title];
  let i = 0;
  let bullets = 0;
  for (; i < rest.length && (rest[i].startsWith("-# ") || !rest[i].trim()); i++) {
    if (!rest[i].trim()) continue;
    const text = plain(rest[i]).slice(3).trim();
    // caminho da tela (Painel › ...) continua pequeno, com -#
    if (text.includes("›") || text === "**Painel**") out.push(`-# ${text}`);
    else if (text) out.push(bullets++ ? `    - ${text}` : `- ${LIST} ${text}`);
  }
  return [...out, ...rest.slice(i)].join("\n");
}

function styleTitles(components) {
  if (!components.some(isPanel)) return components;
  const copy = structuredClone(components);
  let first = true;
  const crumb = CRUMBS.find(([re]) => components.some((c) => has(c, re)));

  const walk = (list) => {
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      const title = node.type === 9 ? node.components?.[node.components.length - 1] : null;
      if (title?.type === 10 && HEADING.test(title.content)) {
        while (list[i + 1]?.type === 10 && list[i + 1].content.startsWith("-# ")) {
          title.content += `\n${list.splice(i + 1, 1)[0].content}`;
        }
      }
      if (node.type === 10 && HEADING.test(node.content)) {
        // junta as linhas "-#" que vieram em textos separados, para o recuo funcionar
        while (list[i + 1]?.type === 10 && list[i + 1].content.startsWith("-# ")) {
          node.content += `\n${list.splice(i + 1, 1)[0].content}`;
        }
        node.content = format(node.content, first);
        if (first && crumb) node.content = addCrumb(node.content, crumb[1]);
        first = false;
      } else if (node.components) walk(node.components);
    }
  };
  walk(copy);
  return copy;
}

module.exports = { styleTitles };
