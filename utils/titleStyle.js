// Estilo dos títulos dos painéis.
// Só o título do TOPO:
//   ## Título
//   - primeira linha
//       - demais linhas
// Os outros títulos (menores) ficam sem traço, e cada linha abaixo deles leva um traço só:
//   **Título**
//   - descrição
// Sem emojis no título; só o subtítulo do topo leva o emoji de lista. Só vale para telas dos sistemas: mensagens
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

// Título de bloco: linha só em negrito (pode ter emoji de estado antes e um valor em crase depois)
const BOLD = /^(?:(?:<a?:\w+:\d+>|[\p{Extended_Pictographic}\uFE0F]) *)*\*\*[^*\n]+\*\*(?: +`[^`\n]*`| +\([^)\n]*\))?$/u;
const isTitle = (content) => {
  const line = content.split("\n")[0];
  return HEADING.test(line) || BOLD.test(line);
};
const MAX_TEXT = 4000;

const isCrumb = (text) => text.includes("›") && /^(\*\*)?[^.:]{1,90}$/.test(text) || text === "**Painel**";

// Vira tópico tudo o que vem abaixo do título (com ou sem "-#"). "first" = título do topo da mensagem
function format(content, first, mark) {
  const [head, ...rest] = content.split("\n");
  const heading = HEADING.test(head);
  const top = heading && first;
  let title = heading ? plain(head) : head.replace(/^- +/, "");
  if (top) title = title.replace(HEADING, "## ");
  const out = [title];
  let bullets = 0;
  for (let i = 0; i < rest.length; i++) {
    const line = rest[i];
    if (!line.trim()) continue;
    if (line.startsWith("```") || line.startsWith(">")) return [...out, ...rest.slice(i)].join("\n");
    if (HEADING.test(line) || BOLD.test(line)) return [...out, format(rest.slice(i).join("\n"), false, mark)].join("\n");
    // linha que já é tópico fica como está (não duplica ao redesenhar)
    if (/^\s*- /.test(line)) {
      out.push(top ? line : line.trimStart());
      bullets++;
      continue;
    }
    const small = line.startsWith("-# ");
    let body = line.replace(/^-# +/, "").replace(/^• +/, "").trim();
    if (small && isCrumb(body)) out.push(`-# ${body}`);
    else {
      if (small) body = body.replace(EMOJI, "").replace(/ {2,}/g, " ").trim();
      if (body) out.push(!top ? `- ${body}` : bullets++ ? `    - ${body}` : `- ${mark}${body}`);
    }
  }
  return out.join("\n");
}

function apply(components, crumb, mark) {
  const copy = structuredClone(components);
  let first = true;

  // junta no título os textos soltos que vêm logo abaixo dele
  const absorb = (title, list, from) => {
    while (list[from]?.type === 10 && !isTitle(list[from].content)) title.content += `\n${list.splice(from, 1)[0].content}`;
  };
  // resumo que fica DEPOIS da linha divisória do cabeçalho: também é subtítulo do topo
  const subtitle = (list, from) => {
    let j = from;
    while (list[j]?.type === 14) j++;
    const node = list[j];
    if (j === from || node?.type !== 10 || isTitle(node.content)) return;
    node.content = format(`## \n${node.content}`, true, mark).split("\n").slice(1).join("\n");
    // o resumo sobe para junto do título e a linha desce para baixo dele (sem nada depois, ela sai)
    list.splice(j, 1);
    list.splice(from, 0, node);
    if (list.slice(from + 1).every((n) => n.type === 14)) list.splice(from + 1);
  };
  const style = (node, list, next) => {
    const heading = HEADING.test(node.content);
    node.content = format(node.content, first, mark);
    if (heading && first) {
      if (!/^\s*- /m.test(node.content)) subtitle(list, next);
      if (crumb) node.content = addCrumb(node.content, crumb[1]);
      first = false;
    }
  };

  const walk = (list) => {
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      if (node.type === 10 && isTitle(node.content)) {
        absorb(node, list, i + 1);
        style(node, list, i + 1);
      } else if (node.type === 9) {
        const [title] = node.components ?? [];
        if (title?.type !== 10 || !isTitle(title.content)) continue;
        absorb(title, node.components, 1);
        // cabeçalho em seção (botão de ligar no canto): a descrição fora dela também entra
        if (HEADING.test(title.content)) absorb(title, list, i + 1);
        style(title, list, i + 1);
      } else {
        if (node.components) walk(node.components);
        for (const item of node.items ?? []) walk(item.components ?? []);
      }
    }
  };
  walk(copy);
  return copy;
}

const size = (node) =>
  (node.content?.length ?? 0) +
  [...(node.components ?? []), ...(node.items ?? [])].reduce((sum, child) => sum + size(child), 0);

function styleTitles(components) {
  if (!components.some(isPanel)) return components;
  const crumb = CRUMBS.find(([re]) => components.some((c) => has(c, re)));
  // o Discord aceita até 4000 caracteres por mensagem: se passar, sai o emoji e, em último caso, fica como estava
  for (const mark of [`${LIST} `, ""]) {
    const result = apply(components, crumb, mark);
    if (result.reduce((sum, c) => sum + size(c), 0) <= MAX_TEXT) return result;
  }
  return components;
}

module.exports = { styleTitles };
