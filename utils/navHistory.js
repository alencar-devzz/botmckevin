// ---------------------------------------------------------------------------
// HISTÓRICO DE NAVEGAÇÃO DO /menu (botão "Voltar" sempre leva à página anterior)
//
// Problema que resolve: o "Voltar" de cada tela tem um custom_id fixo (ex.: nukecfg_home), e esse id sempre
// abre a PRIMEIRA página/aba do sistema. Quem estava em "Comportamento" e abria o editor da mensagem
// voltava para "Visão geral" em vez de voltar para "Comportamento".
//
// Como funciona (vale para todos os sistemas do /menu, sem mudar os painéis):
//   1. Cada mensagem do menu (pelo id dela) guarda uma pilha das telas visitadas. Cada item da pilha tem
//      a "assinatura" da tela (id do Voltar + título/caminho) e a AÇÃO que abriu a tela (o botão ou o select
//      clicado), para poder reabri-la depois.
//   2. record() é chamado pelo utils/menuDecorator.js sempre que o bot atualiza a mensagem:
//        · mesma tela (um toggle, um select de cargos...) -> só atualiza, não empilha;
//        · tela que já estava na pilha                     -> descarta o que veio depois dela;
//        · tela nova                                       -> empilha.
//   3. prepare() é chamado pelo events/interactionCreate.js antes dos handlers. Se o botão clicado é o
//      Voltar da tela atual e existe uma tela anterior, o clique é trocado pela ação que abriu essa tela
//      (customId + values), e o handler normal reabre a página exata, já com os dados atuais.
//      Sem tela anterior (ou sem ação segura para repetir), o Voltar de sempre continua valendo.
//
// Ações perigosas (apagar, restaurar, confirmar, criar...) nunca são repetidas: ficam na pilha só para
// marcar a tela, e o Voltar pula direto para uma tela anterior que seja segura.
// ---------------------------------------------------------------------------

const { strip } = require("./saveNotice");

const TYPE = { ActionRow: 1, Button: 2, TextDisplay: 10 };

const MAX_SESSIONS = 500;
const MAX_DEPTH = 25;
const TTL_MS = 30 * 60 * 1000;

// Ações que mudam dados: nunca são repetidas ao voltar
const UNSAFE = /(reset|restor|delet|del[:_]|remov|clear|clean|confirm|_ok\b|:ok\b|creat|publi|send|enviar|ban|kick|toggle|save|apply|run|exec|nuke_do)/i;

const sessions = new Map(); // id da mensagem -> { stack: [{ sig, backId, entry }], touched }

// ---------- leitura das telas ----------

const toJson = (c) => (typeof c?.toJSON === "function" ? c.toJSON() : c);

function firstText(nodes) {
  for (const node of nodes ?? []) {
    if (!node || typeof node !== "object") continue;
    if (node.type === TYPE.TextDisplay && typeof node.content === "string") return node.content;
    const inner = firstText(node.components);
    if (inner) return inner;
  }
  return "";
}

// O Voltar da tela: o de baixo (botão de navegação) vale
function findBack(nodes) {
  let found = null;
  for (const node of nodes ?? []) {
    if (!node || typeof node !== "object") continue;
    if (node.type === TYPE.Button && node.label === "Voltar" && typeof node.custom_id === "string") found = node.custom_id;
    const inner = findBack(node.accessory ? [node.accessory] : node.components);
    if (inner) found = inner;
  }
  return found;
}

// Texto do título sem formatação, emojis e sem as linhas que o componentStyle remove
function normalize(content) {
  return String(content ?? "")
    .split("\n")
    .filter((line) => !line.startsWith("-# Estado ·"))
    .slice(0, 2)
    .join(" ")
    .replace(/<a?:\w+:\d+>/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
}

// { backId, sig } ou null (tela sem Voltar = tela raiz, não tem histórico)
function describe(components) {
  try {
    const list = strip((components ?? []).map(toJson)); // sem o aviso "Salvo"
    const backId = findBack(list);
    if (!backId) return null;
    return { backId, sig: `${backId}|${normalize(firstText(list))}` };
  } catch {
    return null;
  }
}

// ---------- sessões ----------

function getSession(messageId) {
  const session = sessions.get(messageId);
  if (!session) return null;
  if (Date.now() - session.touched > TTL_MS) {
    sessions.delete(messageId);
    return null;
  }
  return session;
}

function saveSession(messageId, stack) {
  sessions.delete(messageId);
  sessions.set(messageId, { stack, touched: Date.now() });
  while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  return sessions.get(messageId);
}

// Ação do clique que abriu a tela (só botão e select de texto podem ser repetidos)
function entryOf(interaction) {
  const customId = String(interaction.customId ?? "");
  if (UNSAFE.test(customId)) return null;
  if (interaction.isButton?.()) return { kind: "button", customId };
  if (interaction.isStringSelectMenu?.()) return { kind: "select", customId, values: [...(interaction.values ?? [])] };
  return null;
}

// Garante que a pilha começa na tela que está aparecendo agora (reinício do bot, mensagem editada por fora...)
function sync(interaction) {
  const message = interaction.message;
  if (!message?.id) return null;

  const screen = describe(message.components);
  if (!screen) {
    sessions.delete(message.id);
    return null;
  }

  let session = getSession(message.id);
  const stack = session?.stack ?? [];
  const index = stack.findIndex((item) => item.sig === screen.sig);
  if (index >= 0) stack.length = index + 1;
  else stack.splice(0, stack.length, { ...screen, entry: null });

  session = saveSession(message.id, stack);
  return session;
}

function applyEntry(interaction, entry) {
  interaction.customId = entry.customId;
  if (entry.kind !== "select") return;
  // O clique foi num botão, mas o handler do select precisa enxergar um select
  interaction.values = [...entry.values];
  interaction.isButton = () => false;
  interaction.isStringSelectMenu = () => true;
  interaction.isAnySelectMenu = () => true;
}

// ---------- API ----------

// Chamar ANTES dos handlers. Devolve a ação que substituiu o clique do Voltar
// ({ kind: "button" | "select" }) ou null para seguir o fluxo normal.
function prepare(interaction) {
  try {
    if (!(interaction.isMessageComponent?.() || interaction.isModalSubmit?.())) return null;
    const session = sync(interaction);
    if (!session || !interaction.isButton?.()) return null;

    const { stack } = session;
    const top = stack[stack.length - 1];
    if (!top || interaction.customId !== top.backId) return null;

    // Sistema aberto por um select da 1ª tela do /menu: o Voltar da tela inicial dele volta para o menu principal
    if (stack.length === 1 && top.entry?.customId.startsWith("main_sys:")) {
      interaction.__nav = { mode: "root" };
      interaction.customId = "back_main";
      return null;
    }

    for (let i = stack.length - 2; i >= 0; i--) {
      const entry = stack[i].entry;
      if (!entry) continue;
      interaction.__nav = { mode: "back", index: i };
      applyEntry(interaction, entry);
      return entry;
    }

    // Sem tela anterior segura: vale o Voltar de sempre (a tela de destino vira o começo do histórico)
    interaction.__nav = { mode: "root" };
    return null;
  } catch (err) {
    console.error("[NAV] Falha ao preparar o histórico:", err?.message ?? err);
    return null;
  }
}

// Chamar com os components que acabaram de ser enviados (update/editReply de botão, select ou modal)
function record(interaction, components) {
  try {
    const message = interaction.message;
    if (!message?.id) return;
    if (!(interaction.isMessageComponent?.() || interaction.isFromMessage?.())) return;

    const screen = describe(components);
    if (!screen) {
      sessions.delete(message.id);
      return;
    }

    const nav = interaction.__nav;
    interaction.__nav = null; // uma resposta por clique; as próximas contam como "mesma tela"
    const stack = getSession(message.id)?.stack ?? [];

    if (nav?.mode === "back") {
      stack.length = Math.min(nav.index + 1, stack.length);
      if (stack.length) Object.assign(stack[stack.length - 1], screen);
      else stack.push({ ...screen, entry: null });
      saveSession(message.id, stack);
      return;
    }

    if (nav?.mode === "root") {
      saveSession(message.id, [{ ...screen, entry: null }]);
      return;
    }

    const top = stack[stack.length - 1];
    if (top?.sig === screen.sig) return saveSession(message.id, stack); // mesma tela, só atualizou

    const seen = stack.findIndex((item) => item.sig === screen.sig);
    if (seen >= 0) {
      stack.length = seen + 1; // voltou para uma tela que já estava no histórico
      return saveSession(message.id, stack);
    }

    stack.push({ ...screen, entry: entryOf(interaction) });
    while (stack.length > MAX_DEPTH) stack.shift();
    saveSession(message.id, stack);
  } catch (err) {
    console.error("[NAV] Falha ao registrar a tela:", err?.message ?? err);
  }
}

module.exports = { prepare, record, describe };
