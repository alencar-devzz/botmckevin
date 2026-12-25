// Estilo dos títulos dos painéis: título e, abaixo, a descrição, sem emojis.
// Só o título do topo (o primeiro da mensagem, sempre com "##") mostra a descrição em tópico ("- ") e subtópico ("  - ").
// No título do topo a descrição é curta (só duas frases); linhas com valores (estado, canal...) ficam.
// Nos demais, a descrição fica em texto simples, sem traço nem recuo.
// Só vale para telas dos sistemas: mensagens escritas pelo usuário (criador de mensagens,
// portaria, bump, painéis públicos) não mudam.
const PANEL = /^(acc_|apar_|ar:|ausentes_|autoroles_|back_|booster_|bp_(?!verify)|bumpcfg_|cat:|chcfg_|clcfg_|dmm:|dup:|emj:|emos:|figs:|grl_|help:|invcfg_|logs_|main_|menu_|met:|mod_|msg:(?!deco:|pv:|r:)|nukecfg_|page:|pcall_|pcfg_|port_|regras_|rmcfg_|sptcfg_|sr:|tcfg_|tp_(?!verify)|tstaff_|uba:)/;
const HEADING = /^#{1,3} /;
const EMOJI = /<a?:\w+:\d+>|[\p{Extended_Pictographic}\uFE0F]/gu;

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
  PANEL.test(node?.custom_id ?? "") ||
  [...(node?.components ?? []), ...(node?.items ?? [])].some(isPanel) ||
  isPanel_(node?.accessory);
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

const FILLER = "Use as opções abaixo.";

// topo: 1ª linha em tópico e as seguintes em subtópico; nos demais, texto simples
const level = (n, text, top) => (!top ? text : n === 0 ? `- ${text}` : `  - ${text}`);

// linha que mostra um valor (estado, canal, cargo, data): nunca é cortada
const VALUE = /`|<[@#t]|^\*\*[^*]+:\*\*|: \*\*/;

// Descrição do topo: sem emojis e só as duas primeiras frases
function topLines(text, seen, question) {
  const clean = text.replace(EMOJI, "").replace(/ {2,}/g, " ").trim();
  if (!clean) return [];
  if (VALUE.test(clean) || question) return [clean]; // valores e confirmação ("Restaurar?") ficam inteiros
  const free = 2 - (seen.prose ?? 0);
  const out = clean.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/).slice(0, Math.max(free, 0));
  seen.prose = (seen.prose ?? 0) + out.length;
  return out;
}

// Bloco sem texto nenhum ganha uma frase curta (o topo não)
function fill(node, top) {
  if (top || /^(```|>)/m.test(node.content)) return;
  if (/^\s*- /m.test(node.content)) return;
  // título que já tem texto próprio não ganha frases de enchimento
  const own = node.content.split("\n").filter((l) => l.trim() && !isTitle(l) && !/^(-# |\s*- )/.test(l));
  if (!own.length) node.content += `\n${level(0, "Veja e ajuste esta área.", top)}`;
}

// Vira tópico tudo o que vem abaixo do título (com ou sem "-#"). "top" = título do topo da mensagem
function format(content, top, seen = {}) {
  const [head, ...rest] = content.split("\n");
  const heading = HEADING.test(head);
  let title = heading ? plain(head) : head.replace(/^- +/, "");
  if (top) title = `## ${title.replace(HEADING, "").replace(/\*\*/g, "").replace(EMOJI, "").trim()}`;
  const question = head.includes("?");
  const out = [title];
  let bullets = 0;
  const push = (text) => {
    for (const body of top ? topLines(text, seen, question) : [text]) {
      if (!body) continue;
      seen.body = true;
      out.push(level(bullets++, body, top));
    }
  };
  for (let i = 0; i < rest.length; i++) {
    const line = rest[i];
    if (!line.trim()) continue;
    if (line.startsWith("```") || line.startsWith(">")) return [...out, ...rest.slice(i)].join("\n");
    if (HEADING.test(line) || BOLD.test(line)) return [...out, format(rest.slice(i).join("\n"), false, seen)].join("\n");
    // linha que já é tópico é reencaixada no nível certo (não duplica ao redesenhar)
    if (/^\s*- /.test(line)) {
      const item = line.replace(/^\s*- +/, "");
      if (item !== FILLER) push(item);
      continue;
    }
    const small = line.startsWith("-# ");
    let body = line.replace(/^-# +/, "").replace(/^• +/, "").trim();
    if (small && isCrumb(body)) out.push(`-# ${body}`);
    else {
      if (small) body = body.replace(EMOJI, "").replace(/ {2,}/g, " ").trim();
      if (body && body !== FILLER) push(body);
    }
  }
  return out.join("\n");
}

function apply(components, crumb) {
  const copy = structuredClone(components);
  let first = true;

  // junta no título os textos soltos que vêm logo abaixo dele
  const absorb = (title, list, from) => {
    while (list[from]?.type === 10 && !isTitle(list[from].content)) title.content += `\n${list.splice(from, 1)[0].content}`;
  };
  // resumo que fica DEPOIS da linha divisória do cabeçalho: também é subtítulo do topo
  const subtitle = (list, from, isTop) => {
    let j = from;
    while (list[j]?.type === 14) j++;
    const node = list[j];
    if (j === from || node?.type !== 10 || isTitle(node.content)) return null;
    node.content = format(`## \n${node.content}`, isTop).split("\n").slice(1).join("\n");
    // o resumo sobe para junto do título e a linha desce para baixo dele (sem nada depois, ela sai)
    list.splice(j, 1);
    list.splice(from, 0, node);
    if (list.slice(from + 1).every((n) => n.type === 14)) list.splice(from + 1);
    return node;
  };
  const style = (node, list, next) => {
    const isTop = first;
    const seen = {};
    node.content = format(node.content, first, seen);
    first = false;
    const moved = seen.body ? null : subtitle(list, next, isTop);
    const target = moved ?? node;
    fill(target, isTop);
    // o título do topo sempre fica com os dois níveis
    if (isTop && !node.content.split("\n")[0].includes("?") && target.content.match(/^ *- /gm)?.length === 1) {
      target.content += `\n  - ${FILLER}`;
    }
    if (isTop && crumb) node.content = addCrumb(node.content, crumb[1]);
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

// Tira o caminho da tela ("Painel › Moderação › Tickets") de tudo. Frases que só citam um caminho
// (com ponto final ou dois-pontos) continuam.
const ROOT_TRAIL = /^-# +(\*\*Painel\*\*$|(Painel|Menu|Mensagem|Servidor) › )/;
const ANY_TRAIL = /^-# +[^.:!?]*›[^.:!?]*$/;

function stripTrails(list, panel) {
  return list.flatMap((node) => {
    if (node?.type === 10) {
      const content = node.content
        .split("\n")
        .filter((line) => !ROOT_TRAIL.test(line) && !(panel && ANY_TRAIL.test(line)))
        .join("\n");
      return content.trim() ? [{ ...node, content }] : [];
    }
    const copy = { ...node };
    for (const key of ["components", "items"]) if (copy[key]) copy[key] = stripTrails(copy[key], panel);
    // seção não pode ficar sem texto
    if (node.type === 9 && !copy.components.length) return [node];
    return [copy];
  });
}

function styleTitles(components) {
  const panel = components.some(isPanel);
  return stripTrails(addStyle(components), panel);
}

function addStyle(components) {
  if (!components.some(isPanel)) return components;
  const crumb = CRUMBS.find(([re]) => components.some((c) => has(c, re)));
  // o Discord aceita até 4000 caracteres por mensagem: se passar, fica como estava
  const result = apply(components, crumb);
  return result.reduce((sum, c) => sum + size(c), 0) <= MAX_TEXT ? result : components;
}

module.exports = { styleTitles };
