// ---------------------------------------------------------------------------
// SUBTÍTULO "Painel › Opção" E BOTÃO VOLTAR FORA DO CONTAINER (tudo do /menu)
//
// Duas coisas são feitas aqui, para TODAS as telas do /menu de uma vez:
//   1. Logo abaixo do título entra o caminho da tela:  Painel › Moderação › **Tickets**
//   2. O botão "Voltar" sai de dentro do container e fica numa linha própria, embaixo dele
//      (igual ao botão Buscar do menu principal).
//
// Quem chama isso é utils/menuDecorator.js (instalado no events/interactionCreate.js), que passa
// por aqui toda tela enviada em resposta a um botão, select ou modal do /menu.
// Uma tela só é considerada do /menu se tiver algum componente com id de um sistema da lista ROOTS.
// Sistema novo no /menu? Inclua uma linha em ROOTS e pronto.
// ---------------------------------------------------------------------------

const TYPE = { ActionRow: 1, Button: 2, Section: 9, TextDisplay: 10, Separator: 14, Container: 17 };

const GERAL = "Geral";
const COMUNIDADE = "Comunidade";
const MODERACAO = "Moderação";
const SELF = "Self";

// prefix/exact = id dos componentes da tela · trail = caminho depois de "Painel" (nomes curtos, só o essencial)
// home = nomes completos que o título da tela inicial do sistema pode ter (para não repetir no caminho)
const ROOTS = [
  // noArrows: o Status tem um par Ativar/Desativar por módulo; sem isso o 1º "Ativar" iria parar no título
  { prefix: "apar_", trail: ["Aparência"], home: ["Aparência e prefixo", "Aparência do bot"], noArrows: true },
  // editor da mensagem da Portaria (estilo /mensagem): ícones à direita e setas, não vira lista automática
  { prefix: "port_ed", trail: [GERAL, "Portaria"], noArrows: true },
  // telas da Portaria desenhadas à mão (cabeçalho com seletor, ícones à direita e a linha de voltar/buscar/atualizar)
  { prefix: "port_", trail: [GERAL, "Portaria"], noArrows: true },
  { prefix: "autoroles_", trail: [GERAL, "Autoroles"] },
  // telas desenhadas à mão (cabeçalho com liga/desliga, estado, containers e o Voltar na linha de baixo)
  { prefix: "pcfg_", trail: [COMUNIDADE, "Instagram"], home: ["Feeds do Instagram", "Posts e Instagram"], noArrows: true },
  { prefix: "chcfg_", trail: [COMUNIDADE, "Calls"], home: ["Gerenciador de calls"] },
  { prefix: "clcfg_", trail: [COMUNIDADE, "cl"], home: ["Comando cl"] },
  { prefix: "sptcfg_", trail: [COMUNIDADE, "Spotify"], home: ["Comando spotify"] },
  { prefix: "invcfg_", trail: [GERAL, "Convites"] },
  // tela inicial: tem os próprios grupos de botões com emoji on4/off4 (o select do canal é o 1º id da tela), não vira lista
  { prefix: "ausentes_channel", trail: [COMUNIDADE, "Ausentes"], home: ["Canal de ausentes"], noList: true },
  { prefix: "ausentes_", trail: [COMUNIDADE, "Ausentes"], home: ["Canal de ausentes"] },
  { prefix: "tcfg_", trail: [MODERACAO, "Tickets"], home: ["Tickets"], noList: true },
  // noList: botões continuam como botões normais (igual às imagens de referência), só o Ativar/Desativar sobe para o título
  { prefix: "logs_", trail: [GERAL, "Logs"], home: ["Logs e registros"], noList: true },
  // editor da aparência do painel de cargos (estilo /mensagem): ícones à direita e setas, não vira lista automática
  { prefix: "rmcfg_ed", trail: [MODERACAO, "Cargos"], home: ["Gerenciamento de cargos"], noArrows: true },
  { prefix: "rmcfg_", trail: [MODERACAO, "Cargos"], home: ["Gerenciamento de cargos"] },
  // só as telas de configuração (a mensagem pública usa bp_verify e não pode receber caminho)
  { prefix: "bp_panel", trail: [SELF, "Cargos por perfil"], home: ["Cargos por perfil"], noArrows: true },
  { prefix: "bp_token", trail: [SELF, "Cargos por perfil"], home: ["Cargos por perfil"], noArrows: true },
  { prefix: "bp_home", trail: [SELF, "Cargos por perfil"], home: ["Cargos por perfil"], noArrows: true },
  { prefix: "tp_panel", trail: [SELF, "Cargos por tag"], home: ["Cargos por tag"], noArrows: true },
  { prefix: "tp_home", trail: [SELF, "Cargos por tag"], home: ["Cargos por tag"], noArrows: true },
  { prefix: "nukecfg_", trail: [MODERACAO, "nnuke"], home: ["Comando nnuke"] },
  { prefix: "bumpcfg_", trail: [MODERACAO, "Bump"], home: ["Bump reminder"] },
  // noArrows: a tela já tem os próprios toggles (on4/off4) por recurso, não pode virar lista com setas
  { prefix: "pcall_", trail: ["Outros", "Presença em call"], home: ["Presença em call"], noArrows: true },
  { prefix: "em:", trail: [COMUNIDADE, "Evento de Moedas"], home: ["Evento de Moedas"] },
  // Criador de mensagens aberto pelo /menu (só ele tem a linha de navegação msg:hist:*)
  // noArrows: telas de navegação/editor que NÃO viram lista com setas (só as telas de configuração viram)
  { prefix: "msg:hist:", trail: ["Outros", "Criador de mensagens"], home: ["Criador de mensagens"], noArrows: true },
  { prefix: "cat:geral:", trail: [GERAL], home: ["Geral"], noArrows: true },
  { prefix: "cat:comunidade:", trail: [COMUNIDADE], home: ["Comunidade"], noArrows: true },
  { prefix: "cat:moderacao:", trail: [MODERACAO], noArrows: true },
  { prefix: "cat:self:", trail: [SELF], noArrows: true },
];

const MAX_CRUMB = 45;

// ---------- texto ----------

// Remove emoji customizado, menções e símbolos de formatação (o subtítulo é só texto simples)
function cleanTitle(value) {
  const s = String(value ?? "")
    .replace(/<a?:\w+:\d+>/g, "")
    .replace(/<[@#&!][^>]*>/g, "")
    .replace(/[*_~`|>›\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > MAX_CRUMB ? `${s.slice(0, MAX_CRUMB - 1)}…` : s;
}

// Escapa o que o staff digitou na busca para não bagunçar a formatação
const escapeMd = (value) => String(value ?? "").replace(/([\\*_~`|>])/g, "\\$1").replace(/\s+/g, " ").trim();

const norm = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

// trail = [] -> "Painel" · ["Moderação"] -> "Painel › **Moderação**" · só o último fica em negrito
function crumbLine(trail = []) {
  const list = trail.filter(Boolean);
  if (!list.length) return "-# **Painel**";
  const head = list.slice(0, -1).map((t) => `${t} › `).join("");
  return `-# Painel › ${head}**${list[list.length - 1]}**`;
}

// Tela de resultados da busca: Painel › **Buscar** ticket
function searchCrumbLine(query) {
  return `-# Painel › **Buscar** ${escapeMd(query).slice(0, 60)}`;
}

const CRUMB_MARK = /(^|\n)-# (\*\*Painel\*\*|Painel › )/;

// ---------- detecção do sistema ----------

function collectCustomIds(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (typeof node.custom_id === "string") out.push(node.custom_id);
  if (Array.isArray(node.components)) node.components.forEach((c) => collectCustomIds(c, out));
  if (node.accessory) collectCustomIds(node.accessory, out);
  return out;
}

// Resolve o primeiro sistema (ROOTS) que aparece nos ids da tela
function detectRoot(components) {
  const ids = collectCustomIds({ components });
  for (const id of ids) {
    const root = ROOTS.find((r) => (r.exact ? id === r.exact : id.startsWith(r.prefix)));
    if (root) return root;
  }
  return null;
}

// ---------- montagem ----------

// Primeiro TextDisplay do container (direto ou dentro da primeira seção): é o título da tela
function findTitleDisplay(container) {
  for (const child of container.components ?? []) {
    if (child.type === TYPE.TextDisplay) return child;
    if (child.type === TYPE.Section) {
      const first = (child.components ?? []).find((c) => c.type === TYPE.TextDisplay);
      if (first) return first;
    }
  }
  return null;
}

function addCrumb(container, root) {
  const display = findTitleDisplay(container);
  if (!display || typeof display.content !== "string") return;
  if (CRUMB_MARK.test(display.content)) return; // já tem o subtítulo

  const match = display.content.match(/^(#{1,3}[ \t]+[^\n]*)/);
  if (!match) return; // primeira linha não é um título

  const trail = [...root.trail];
  const title = cleanTitle(match[1].replace(/^#{1,3}[ \t]+/, ""));
  const known = [trail[trail.length - 1], ...(root.home ?? [])].map(norm);
  if (title && !known.includes(norm(title))) trail.push(title);

  const rest = display.content.slice(match[1].length).replace(/^\n/, "");
  display.content = `${match[1]}\n${crumbLine(trail)}${rest ? `\n${rest}` : ""}`;
}

const isBack = (c) => c?.type === TYPE.Button && c.label === "Voltar" && typeof c.custom_id === "string";

// Tira o "Voltar" de dentro do container e devolve o botão (ou null)
function extractBack(containers) {
  const found = [];
  for (const container of containers) {
    for (const child of container.components ?? []) {
      if (child.type !== TYPE.ActionRow) continue;
      for (const button of child.components ?? []) if (isBack(button)) found.push({ container, row: child, button });
    }
  }
  if (!found.length) return null;

  const chosen = found[found.length - 1]; // o de baixo é o botão de navegação da tela
  for (const hit of found) {
    if (hit.button.custom_id !== chosen.button.custom_id) continue;
    hit.row.components = hit.row.components.filter((b) => b !== hit.button);
    if (!hit.row.components.length) {
      hit.container.components = hit.container.components.filter((c) => c !== hit.row);
    }
  }

  // Sobrou separador pendurado no fim do container? Tira.
  for (const container of containers) {
    const list = container.components ?? [];
    while (list.length && list[list.length - 1].type === TYPE.Separator) list.pop();
  }
  return chosen.button;
}


// ---------- botões à direita (estilo lista com seta) ----------
//
// Nas telas de CONFIGURAÇÃO, cada linha de botões vira uma lista: o nome da opção à esquerda e, à direita,
// um botão só com a seta. O custom_id, o estilo (verde, vermelho, azul) e o estado desativado de cada botão
// são mantidos, então os handlers continuam funcionando sem mudar nada.
//
// O Discord só aceita 40 componentes por mensagem (contando tudo que está dentro). Cada opção em lista
// custa 3 (seção + texto + botão) contra 1 do botão solto, então a conversão vai de cima para baixo e
// para quando o limite chegaria. Telas muito cheias ficam com as últimas linhas como botões normais.
const ARROW_EMOJI = { name: "right2", id: "1576686028587012217" };
const ON_EMOJI = { name: "on4", id: "1579996428456034514" };
const OFF_EMOJI = { name: "off4", id: "1579996465475100862" };
const MAX_COMPONENTS = 40;

function countComponents(node) {
  if (!node || typeof node !== "object") return 0;
  let total = 1;
  if (Array.isArray(node.components)) for (const child of node.components) total += countComponents(child);
  if (node.accessory) total += countComponents(node.accessory);
  return total;
}

const emojiMarkup = (emoji) => {
  if (!emoji) return "";
  if (emoji.id) return `<${emoji.animated ? "a" : ""}:${emoji.name ?? "e"}:${emoji.id}> `;
  return emoji.name ? `${emoji.name} ` : "";
};

// Linha só de botões comuns com texto (sem link, sem botão só de ícone, sem contador de página)
function isArrowRow(row) {
  const list = row?.components ?? [];
  if (row?.type !== TYPE.ActionRow || !list.length) return false;
  return list.every(
    (b) =>
      b?.type === TYPE.Button &&
      b.style !== 5 &&
      !b.url &&
      typeof b.custom_id === "string" &&
      typeof b.label === "string" &&
      b.label.trim() &&
      !/^\d+\s*\/\s*\d+$/.test(b.label.trim())
  );
}

const cleanLabel = (label) => String(label).replace(/[*_~`|]/g, "").replace(/\s+/g, " ").trim();
const YES = /^(sim|ativad[oa]|ligad[oa]|on)$/i;
const NO = /^(n[aã]o|desativad[oa]|desligad[oa]|off)$/i;

// Qual emoji o botão mostra: chave ligada/desligada (estado atual) ou a seta.
//   "Desativar" / "Lembrete: Sim"  -> ligado (on)
//   "Ativar"    / "Lembrete: Não"  -> desligado (off)
function stateOf(label) {
  const clean = cleanLabel(label);
  if (/^desativar\b/i.test(clean) || /^desligar\b/i.test(clean)) return "on";
  if (/^ativar\b/i.test(clean) || /^ligar\b/i.test(clean)) return "off";
  const cut = clean.lastIndexOf(":");
  if (cut > 0) {
    const value = clean.slice(cut + 1).trim();
    if (YES.test(value)) return "on";
    if (NO.test(value)) return "off";
  }
  return null;
}

const toggleEmoji = (state) => ({ ...(state === "on" ? ON_EMOJI : OFF_EMOJI) });

// Botão que já traz o emoji on4/off4 (ou "Nome: Sim/Não" no rótulo): ligado ou desligado
const emojiState = (button) => {
  const id = button?.emoji?.id;
  if (id === ON_EMOJI.id) return "on";
  if (id === OFF_EMOJI.id) return "off";
  return null;
};
const buttonState = (button) => emojiState(button) ?? stateOf(button?.label);

// Troca "Microfone: Sim" / "Microfone: Não" por "Microfone" + emoji on4/off4, em qualquer botão da tela
// (os botões já saem assim dos painéis; isto cobre os que ainda mandarem o texto no rótulo)
function normalizeStateButtons(nodes) {
  for (const node of nodes ?? []) {
    if (!node || typeof node !== "object") continue;
    const fix = (b) => {
      if (b?.type !== TYPE.Button || b.style === 5 || typeof b.label !== "string" || b.emoji?.id) return;
      const m = b.label.match(/^(.+?):\s*(Sim|N[aã]o)$/i);
      if (!m) return;
      b.label = m[1].trim();
      b.emoji = toggleEmoji(/^sim$/i.test(m[2]) ? "on" : "off");
    };
    fix(node);
    if (node.accessory) fix(node.accessory);
    if (Array.isArray(node.components)) normalizeStateButtons(node.components);
  }
}

// Ícones que já existem no código (nome + id do emoji personalizado)
const ICON = {
  arrow: ARROW_EMOJI,
  gear: { name: "settings2", id: "1579714999436185761" },
  pencil: { name: "pencil4", id: "1579704719960580226" },
  brush: { name: "palette", id: "1579377343821254716" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  trash: { name: "trash", id: "1576686145683718164" },
  reload: { name: "reload2", id: "1576686116386381984" },
  send: { name: "send", id: "1576686091761885218" },
  search: { name: "lupa", id: "1576686122501808438" },
  clock: { name: "clock", id: "1576686104747442348" },
  member: { name: "member", id: "1576685957745352939" },
  channel: { name: "hashtag", id: "1576686055740932290" },
  note: { name: "note", id: "1576685963382489248" },
  touch: { name: "interaction", id: "1576686140130459881" },
  up: { name: "up", id: "1576685975084732557" },
  down: { name: "down", id: "1576685981011148913" },
  more: { name: "more", id: "1576686110333992990" },
  left: { name: "left2", id: "1576686022643814480" },
  right: { name: "right2", id: "1576686028587012217" },
};

// Descrição (e ícone) de cada botão de configuração, pelo custom_id. O título vem do próprio rótulo do botão.
// Botão que não está aqui continua funcionando: vira uma linha só com o título.
const META = [
  // Canal de ausentes
  [/^ausentes_mic$/, { desc: "Quem entra no canal fica sem falar." }],
  [/^ausentes_audio$/, { desc: "Quem entra no canal fica sem ouvir." }],
  [/^ausentes_logjoin$/, { desc: "Registra quem entra no canal." }],
  [/^ausentes_logleave$/, { desc: "Registra quem sai do canal." }],
  [/^ausentes_admins$/, { desc: "Administradores nunca são bloqueados." }],
  [/^ausentes_page:roles$/, { desc: "Cargos que nunca são bloqueados.", icon: "gear" }],
  [/^ausentes_edit$/, { desc: "Desconecta quem passar do tempo definido.", icon: "clock" }],
  [/^ausentes_page:tools$/, { desc: "Ferramentas do canal de ausentes.", icon: "gear" }],
  [/^ausentes_clear$/, { desc: "Desvincula o canal de voz de ausentes.", icon: "trash" }],
  // Comando cl
  [/^clcfg_old$/, { desc: "Apaga também mensagens com mais de 14 dias." }],
  [/^clcfg_pinned$/, { desc: "Mensagens fixadas não são apagadas." }],
  [/^clcfg_trigger$/, { desc: "Apaga também a mensagem que digitou o cl." }],
  [/^clcfg_notice$/, { desc: "Mostra um aviso no canal depois de limpar." }],
  [/^clcfg_log$/, { desc: "Registra a limpeza no log de mensagens." }],
  [/^clcfg_page:roles$/, { desc: "Cargos permitidos, bloqueados e sem espera.", icon: "gear" }],
  [/^clcfg_page:channels$/, { desc: "Canais permitidos e bloqueados.", icon: "gear" }],
  [/^clcfg_edit$/, { desc: "Quantidade de mensagens, busca e tempo de espera.", icon: "pencil" }],
  // Bump reminder
  [/^bumpcfg_toggle:remind$/, { desc: "Avisa quando chegar a hora de dar bump." }],
  [/^bumpcfg_toggle:thank$/, { desc: "Agradece quem deu o bump." }],
  [/^bumpcfg_toggle:mentionLastBumper$/, { desc: "Marca quem bumpou por último no lembrete." }],
  [/^bumpcfg_toggle:thanksMention$/, { desc: "Marca a pessoa no agradecimento." }],
  [/^bumpcfg_toggle:deleteOldReminder$/, { desc: "Apaga o lembrete anterior quando alguém dá bump." }],
  [/^bumpcfg_page:channels$/, { desc: "Canal do lembrete, bot de bump e cargos marcados.", icon: "gear" }],
  [/^bumpcfg_page:reminder$/, { desc: "Texto, imagem e formato do lembrete.", icon: "pencil" }],
  [/^bumpcfg_page:thanks$/, { desc: "Texto, imagem e formato do agradecimento.", icon: "pencil" }],
  [/^bumpcfg_timing$/, { desc: "Tempo entre bumps, repetição e detecção.", icon: "clock" }],
  [/^bumpcfg_preview$/, { desc: "Veja como a mensagem vai ficar.", icon: "search" }],
  [/^bumpcfg_send$/, { desc: "Envia o lembrete agora, sem esperar.", icon: "send" }],
  // Gerenciamento de cargos
  [/^rmcfg_reset_rules$/, { desc: "Volta as regras de quem gerencia quem ao padrão.", icon: "reload" }],
  [/^rmcfg_edit:texts$/, { desc: "Título, descrições e rodapé do painel.", icon: "pencil" }],
  [/^rmcfg_edit:btn1$/, { desc: "Nomes e emojis dos botões, parte 1.", icon: "pencil" }],
  [/^rmcfg_edit:btn2$/, { desc: "Nomes e emojis dos botões, parte 2.", icon: "pencil" }],
  [/^rmcfg_edit:other$/, { desc: "Cor do painel e miniatura.", icon: "brush" }],
  [/^rmcfg_perpage$/, { desc: "Quantos cargos aparecem em cada página.", icon: "gear" }],
  [/^rmcfg_reset_ui$/, { desc: "Volta o visual do painel ao padrão.", icon: "reload" }],
  // Portaria (boas-vindas, saídas e DM)
  [/^port_msg:/, { desc: "Título, mensagem e rodapé.", icon: "pencil" }],
  [/^port_img:/, { desc: "Imagens que aparecem na mensagem.", icon: "gallery" }],
  [/^port_thumb:/, { desc: "Miniatura ao lado do texto (formato Container).", icon: "gallery" }],
  [/^port_color:/, { desc: "Cor da barra lateral da mensagem.", icon: "brush" }],
  [/^port_style:/, { desc: "Container (com mídia) ou texto comum.", icon: "gear" }],
  [/^port_delay:/, { desc: "Apaga a mensagem depois de um tempo.", icon: "trash" }],
  // Evento de Moedas
  [/^em:comando$/, { desc: "Palavra que as pessoas digitam para participar.", icon: "pencil" }],
  [/^em:emoji$/, { desc: "Emoji que o bot usa para reagir.", icon: "pencil" }],
  [/^em:recompensa$/, { desc: "Mínimo e máximo de moedas por evento.", icon: "gear" }],
  [/^em:intervalo$/, { desc: "Tempo entre um evento e outro.", icon: "clock" }],
  [/^em:janela$/, { desc: "Tempo para participar de cada evento.", icon: "clock" }],
  [/^em:limpeza$/, { desc: "O que o bot apaga depois do evento.", icon: "trash" }],
  [/^em:ed:embed:home$/, { desc: "Texto, imagem e cor da mensagem do evento.", icon: "pencil" }],
  [/^em:ed:win:home$/, { desc: "Texto, imagem e cor da mensagem do ganhador.", icon: "pencil" }],
];

const metaOf = (customId) => META.find(([re]) => re.test(String(customId ?? "")))?.[1] ?? null;

// Botões de confirmação/saída ficam como botões normais (não são opções de configuração)
// Botões de ação do editor de mensagem (igual ao /mensagem: texto, lado a lado, azul e vermelho) também ficam como botões
const EDITOR_ACTIONS = /^(editar|definir|trocar|remover|limpar|restaurar)( t[ií]tulo e)? (texto|imagem|miniatura|arquivo|[aá]udio)\b|^(enviar|trocar) arquivo\b|^cor personalizada\b/i;
const KEEP_AS_BUTTON = new RegExp(`${/^(confirmar|cancelar|sim|n[aã]o|salvar|voltar|fechar|continuar|aplicar|enviar)\b/.source}|${EDITOR_ACTIONS.source}`, "i");

// Ícone pelo nome do botão (mesmos ícones do /mensagem e dos Tickets). A primeira regra que combinar vale.
const LABEL_ICONS = [
  [/mover.*(cima|acima)|subir/i, "up"],
  [/mover.*(baixo|abaixo)|descer/i, "down"],
  [/restaurar|resetar/i, "reload"],
  [/remover|apagar|excluir|limpar/i, "trash"],
  [/pr[eé]-?visualiz|pr[eé]via|testar/i, "search"],
  [/\banterior\b|\banteriores\b/i, "left"],
  [/pr[oó]xim[oa]s?\b/i, "right"],
  [/imagem|imagens|miniatura|banner|m[ií]dia|capa|avatar|foto|galeria/i, "gallery"],
  [/\bcor\b|cores|apar[eê]ncia|visual|estilo|tema|paleta/i, "brush"],
  [/bot[oõ]es|intera[cç]/i, "touch"],
  [/vari[aá]veis|marcadores/i, "more"],
  [/enviar|publicar/i, "send"],
  [/editar|definir|trocar|texto|mensagem|t[ií]tulo|descri[cç][aã]o|embed/i, "pencil"],
];

// Qual ícone vai à direita: chave on/off (estado), o do META, ou um pelo tipo do botão
function accessoryIcon(button, meta) {
  const state = buttonState(button);
  if (state) return toggleEmoji(state);
  if (meta?.icon) return { ...ICON[meta.icon] };
  const label = cleanLabel(button.label);
  for (const [re, icon] of LABEL_ICONS) if (re.test(label)) return { ...ICON[icon] };
  if (button.style === 4) return { ...ICON.trash };
  return { ...ICON.gear };
}

function makeAccessory(button, emoji) {
  // Mantém a cor de destaque (azul, verde, vermelho) dos botões de ação; o resto fica neutro
  const style = [1, 3, 4].includes(button.style) ? button.style : 2;
  const accessory = { type: TYPE.Button, style, custom_id: button.custom_id, emoji };
  if (button.disabled) accessory.disabled = true;
  return accessory;
}

// "Lembrete: Sim" -> título "Lembrete" + chave on/off · "Cargos por página: 5" -> título + "Agora: 5"
// A descrição vem do META; o botão fica sozinho no canto direito.
function arrowSection(button) {
  const clean = cleanLabel(button.label);
  const cut = clean.indexOf(":");
  const hasValue = cut > 0 && cut < clean.length - 1;
  const title = hasValue ? clean.slice(0, cut).trim() : clean;
  const value = hasValue ? clean.slice(cut + 1).trim() : "";

  const meta = metaOf(button.custom_id);
  const state = buttonState(button);
  // o emoji on4/off4 vai para o botão da direita, não repete no título
  const lines = [`${emojiState(button) ? "" : emojiMarkup(button.emoji)}**${title}**`];
  if (value && !state) lines.push(`-# Agora: **${value}**${meta?.desc ? ` · ${meta.desc}` : ""}`);
  else if (meta?.desc) lines.push(`-# ${meta.desc}`);
  else if (/^restaurar/i.test(title)) lines.push("-# Volta as opções para o padrão.");

  return {
    type: TYPE.Section,
    components: [{ type: TYPE.TextDisplay, content: lines.join("\n") }],
    accessory: makeAccessory(button, accessoryIcon(button, meta)),
  };
}

// Botão geral de ligar/desligar o sistema: "Ativar" / "Desativar" / "Ligar" / "Desligar" (aceita "comando", "menu"
// e "sistema" depois). Vai SEMPRE para o canto direito do título da tela.
const isMasterToggle = (b) => /^(ativar|desativar|ligar|desligar)( comando| menu| sistema)?$/i.test(cleanLabel(b?.label ?? ""));

// Quando o botão geral está numa linha de ajuste (texto + botão ao lado), vários botões da tela podem ter o
// mesmo rótulo ("Carteira: Ativar"). Só sobe o que tem id de botão geral: xxx_toggle, xxx:toggle, xxx_toggle:enabled, xxx_master...
const MASTER_ID = /(^|[_:])(toggle|master)(:(enabled|all|dm|welcome|leave|filter))?$/;

const isInteractive = (c) => c.type === TYPE.ActionRow || c.type === TYPE.Section;

function pullMasterToggle(containers) {
  // 1) botão numa linha de botões (ActionRow)
  for (const container of containers) {
    for (const child of container.components ?? []) {
      if (!isArrowRow(child)) continue;
      const found = child.components.find(isMasterToggle);
      if (!found) continue;
      child.components = child.components.filter((b) => b !== found);
      container.components = container.components.filter((c) => c !== child || child.components.length > 0);
      return found;
    }
  }

  // 2) botão na linha de ajuste "Ajustes rápidos" (Section com o botão ao lado do texto)
  for (const container of containers) {
    for (const child of container.components ?? []) {
      const accessory = child.type === TYPE.Section ? child.accessory : null;
      if (!accessory || accessory.type !== TYPE.Button) continue;
      if (!isMasterToggle(accessory) || !MASTER_ID.test(String(accessory.custom_id ?? ""))) continue;

      // Linha com vários textos (título + descrição + estado): o título já está no topo da tela, os outros textos ficam
      const keep = child.components.length > 1 ? child.components.slice(1) : [];
      container.components = container.components.flatMap((c) => (c === child ? keep : [c]));
      // Sobrou só o subtítulo ("Ajustes rápidos") sem nenhuma opção? Tira o container vazio.
      if (!keep.length && !container.components.some(isInteractive)) container.components = [];
      return accessory;
    }
  }
  return null;
}

function applyArrowRows(items, root = {}) {
  const containers = items.filter((c) => c.type === TYPE.Container);
  if (!containers.length) return;
  let total = items.reduce((sum, item) => sum + countComponents(item), 0);

  // ligar/desligar do sistema no canto superior direito do título (se o título for texto solto)
  const head = containers[0];
  const first = head.components?.[0];
  if (first?.type === TYPE.TextDisplay && total + 2 <= MAX_COMPONENTS) {
    const master = pullMasterToggle(containers);
    if (master) {
      const state = stateOf(master.label);
      head.components[0] = {
        type: TYPE.Section,
        components: [first],
        accessory: { ...makeAccessory({ ...master, style: 2 }, toggleEmoji(state)) },
      };
      total += 2;
    }
  }

  // noList: telas que já têm o visual de lista desenhado à mão (Tickets) não passam pela conversão automática
  if (process.env.MENU_BOTOES_LISTA === "off" || root.noList) return; // "off" volta às linhas de botões de antes

  // Cada grupo (container) de botões de configuração vira uma lista: título e descrição à esquerda, botão à direita.
  // O limite de 40 componentes vale: o grupo converte inteiro ou fica como estava (nada de metade em lista e metade em botões).
  for (const container of containers) {
    const list = container.components ?? [];
    const rows = list.filter((c) => isArrowRow(c) && !c.components.some((b) => KEEP_AS_BUTTON.test(cleanLabel(b.label))));
    if (!rows.length) continue;

    // O espaçamento entre linhas de botões (separador sem linha) não faz mais falta entre as seções
    const spacers = list.filter((c) => c.type === TYPE.Separator && c.divider === false);
    const delta = rows.reduce((sum, row) => sum + 2 * row.components.length - 1, 0) - spacers.length;
    if (total + delta > MAX_COMPONENTS) continue;

    container.components = list
      .filter((c) => !spacers.includes(c))
      .flatMap((c) => (rows.includes(c) ? c.components.map(arrowSection) : [c]));
    total += delta;
  }
}

// Rede de segurança: botão à direita de uma seção que ficou só com texto (ex.: "Abrir") ganha o ícone.
// Mantém o texto e o estilo. Não mexe em link, voltar/confirmar, liga/desliga nem em quem já tem emoji.
// Botões de texto da Portaria que ficam sem ícone de propósito (Abrir editor, Definir, Testar)
const PLAIN_BUTTON = /^port_(edopen|delay|test)(:|$)/;

function addMissingIcons(nodes) {
  for (const node of nodes ?? []) {
    if (!node || typeof node !== "object") continue;
    const b = node.type === TYPE.Section ? node.accessory : null;
    if (b?.type === TYPE.Button && b.style !== 5 && !b.url && !b.emoji && typeof b.label === "string" && !PLAIN_BUTTON.test(String(b.custom_id ?? ""))) {
      const label = cleanLabel(b.label);
      if (label && !/^(confirmar|cancelar|sim|n[aã]o|salvar|voltar|fechar|continuar|aplicar|enviar)\b/i.test(label) && !buttonState(b)) {
        const hit = LABEL_ICONS.find(([re]) => re.test(label))?.[1] ?? (/^abrir\b/i.test(label) ? "gear" : null);
        if (hit) b.emoji = { ...ICON[hit] };
      }
    }
    if (Array.isArray(node.components)) addMissingIcons(node.components);
  }
}

// Recebe os components de uma resposta (builders ou JSON) e devolve a versão final.
// Telas que não são do /menu voltam exatamente como entraram.
function decorateComponents(components) {
  if (!Array.isArray(components) || !components.length) return components;

  const json = components.map((c) => (typeof c?.toJSON === "function" ? c.toJSON() : c));
  if (!json.some((c) => c?.type === TYPE.Container)) return components;

  const root = detectRoot(json);
  if (!root) return components;

  const copy = structuredClone(json);
  normalizeStateButtons(copy);
  const containers = copy.filter((c) => c.type === TYPE.Container);

  addCrumb(containers[0], root);

  const back = extractBack(containers);
  const result = copy.filter((c) => c.type !== TYPE.Container || (c.components ?? []).length > 0);
  if (back) result.push({ type: TYPE.ActionRow, components: [back] });

  if (!root.noArrows) applyArrowRows(result, root);
  addMissingIcons(result);
  // applyArrowRows pode ter esvaziado um container (a linha do botão geral era a única opção dele)
  return result.filter((c) => c.type !== TYPE.Container || (c.components ?? []).length > 0);
}

module.exports = { crumbLine, searchCrumbLine, decorateComponents, ROOTS, detectRoot };
