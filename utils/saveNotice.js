// Aviso "Salvo" do /menu.
//  - ligar/desligar: o aviso aparece na hora, em um container separado no topo;
//  - outras alterações: ficam anotadas e aparece o botão de salvar (último, fora do container);
//    o aviso surge quando ele é clicado.
// O aviso some sozinho depois de 5 segundos (a mensagem é editada).
const CARD_ID = 9001;
const SAVE_ROW_ID = 9002;
const SAVE_CUSTOM_ID = "menu_save";
// Emoji do botão de salvar
const SAVE_EMOJI = { name: "save", id: "1585736235824193737" };
const HIDE_MS = 5000;
const ACCENT = 0x0a5ad6;
const ON_ID = "1584704369755033760";
const OFF_ID = "1584704367964192848";

// Só telas de configuração (o criador de mensagens edita rascunho, não entra)
const CONFIG = /^(tcfg_|apar_|port_|autoroles_|pcfg_|chcfg_|clcfg_|sptcfg_|invcfg_|ausentes_|logs_|rmcfg_|bp_panel|bp_token|bp_home|tp_panel|tp_home|nukecfg_|bumpcfg_|pcall_|ar:|acc_)/;
// Cliques que só navegam ou mostram algo: nunca contam como alteração
const NAV = /(^|[_:])(page|tab|go|home|open|back|nav|hist|view|prev|preview|test|search|edopen)([_:]|$)/i;
const RESET = /(reset|restor|clear|delet|remov)/i;

const sessions = new Map(); // id da mensagem -> { items: Map }
const timers = new Map();

const json = (c) => (typeof c?.toJSON === "function" ? c.toJSON() : c);
const children = (n) => [...(n?.components ?? []), ...(n?.items ?? []), ...(n?.groups ?? []), ...(n?.accessory ? [n.accessory] : [])];
const walk = (nodes, fn) => {
  for (const n of nodes ?? []) {
    if (!n || typeof n !== "object") continue;
    fn(n);
    walk(children(n), fn);
  }
};
const some = (nodes, test) => {
  let found = false;
  walk(nodes, (n) => (found ||= Boolean(test(n))));
  return found;
};

const strip = (list) => list.filter((c) => c.id !== CARD_ID && c.id !== SAVE_ROW_ID);

const plain = (s) =>
  String(s ?? "")
    .replace(/<a?:\w+:\d+>/g, "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u2063]/gu, "")
    .replace(/\*\*|__|~~/g, "")
    .replace(/^\s*(#{1,3}|-#|-)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
const clip = (s, max = 70) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const toggleState = (b) => (b?.emoji?.id === ON_ID ? "Ligado" : b?.emoji?.id === OFF_ID ? "Desligado" : null);

function title(list) {
  let first = "";
  walk(list, (n) => {
    if (!first && n.type === 10) first = plain(n.content.split("\n")[0]);
  });
  return first;
}

// Foto dos valores mostrados na tela: nome da opção -> valor
function snapshot(list) {
  const state = new Map();
  const add = (key, value) => {
    if (!key || !value) return;
    state.set(key, state.has(key) ? `${state.get(key)} ${value}` : value);
  };
  let label = "";
  const readText = (content) => {
    for (const raw of String(content).split("\n")) {
      if (/›|\*\*Painel\*\*|<t:|Latência/.test(raw)) continue;
      const pair = plain(raw.replace(/\*\*([^*]+?):\*\*/g, "$1:")).match(/^([^:·]{2,40}):\s+(.+)$/);
      const bold = raw.match(/^(?:#{1,3} +)?(?:<a?:\w+:\d+> *)?\*\*([^*]+)\*\*(.*)$/);
      if (/^#{1,3} /.test(raw)) label = plain(raw);
      else if (bold) {
        label = plain(bold[1]).replace(/:$/, "");
        add(label, plain(bold[2]));
      } else if (pair) add(pair[1].trim(), pair[2]);
      else add(label, plain(raw));
    }
  };
  const visit = (n) => {
    if (!n || typeof n !== "object") return;
    if (n.type === 10) return readText(n.content);
    if (n.type === 9) {
      (n.components ?? []).forEach(visit);
      const on = toggleState(n.accessory);
      if (on) state.set(`${label}\u0000chave`, on);
      return;
    }
    if (n.type === 2) {
      const on = toggleState(n);
      if (on) state.set(`${plain(n.label) || label}\u0000chave`, on);
      return;
    }
    if ([3, 5, 6, 7, 8].includes(n.type)) {
      if (/^page:|tab|_section/.test(n.custom_id ?? "")) return;
      const mention = { role: "<@&", user: "<@", channel: "<#" };
      const picked = n.default_values?.length
        ? n.default_values.map((v) => `${mention[v.type]}${v.id}>`)
        : (n.options ?? []).filter((o) => o.default).map((o) => o.label);
      state.set(`${label || plain(n.placeholder)}\u0000${n.custom_id}`, picked.join(", ") || "nenhum");
      return;
    }
    children(n).forEach(visit);
  };
  list.filter((c) => c.type === 17).forEach(visit);
  return state;
}

function diff(before, after) {
  const items = [];
  for (const [key, value] of after) {
    const old = before.get(key);
    if (old === undefined || old === value) continue;
    const name = key.split("\u0000")[0] || "Configuração";
    const isToggle = /^(ligado|desligado|ativado|desativado|sim|não)$/i;
    items.push({
      name,
      toggle: isToggle.test(old) && isToggle.test(value),
      line: `- ${name} · ~~${clip(old)}~~ → **${clip(value)}**`,
    });
  }
  return items;
}

function changesOf(interaction, before, after) {
  const id = String(interaction.customId ?? "");
  const modal = Boolean(interaction.isModalSubmit?.());
  const reset = RESET.test(id);
  const toggled = /(^|[_:])(toggle|master)([_:]|$)/.test(id);
  if (NAV.test(id) && !reset) return [];
  // tela pedindo confirmação: ainda não mudou nada
  if (some(after, (n) => n.type === 2 && /^(confirmar|sim,)/i.test(n.label ?? ""))) return [];

  const sameScreen = title(before) === title(after);
  const items = sameScreen ? diff(snapshot(before), snapshot(after)) : [];
  if (items.length) return items;

  if (!(modal || reset || toggled || (sameScreen && interaction.isAnySelectMenu?.()))) return [];
  let name = "";
  walk(before, (n) => {
    if (n.custom_id === id) name ||= plain(n.label);
  });
  name ||= title(after) || "Configuração";
  return [{ name, toggle: toggled, line: `- ${name} · **${reset ? "restaurado" : "atualizado"}**` }];
}

function card(interaction, items) {
  const content = [
    "**Salvo**",
    ...items.slice(-10).map((i) => i.line),
    `-# Por <@${interaction.user.id}> · <t:${Math.floor(Date.now() / 1000)}:R>`,
  ].join("\n");
  const text = { type: 10, content: content.slice(0, 1500) };
  const avatar = interaction.client?.user?.displayAvatarURL?.({ extension: "png", size: 128 });
  return {
    type: 17,
    id: CARD_ID,
    accent_color: ACCENT,
    components: avatar ? [{ type: 9, components: [text], accessory: { type: 11, media: { url: avatar } } }] : [text],
  };
}

const saveRow = () => ({
  type: 1,
  id: SAVE_ROW_ID,
  components: [{ type: 2, style: 2, custom_id: SAVE_CUSTOM_ID, emoji: { ...SAVE_EMOJI } }],
});

function cancelHide(messageId) {
  clearTimeout(timers.get(messageId));
  timers.delete(messageId);
}

function hideLater(messageId, edit, components) {
  cancelHide(messageId);
  const timer = setTimeout(() => {
    timers.delete(messageId);
    edit({ components, allowedMentions: { parse: [] } }).catch(() => {});
  }, HIDE_MS);
  timer.unref?.();
  timers.set(messageId, timer);
}

// Chamado pelo utils/menuDecorator.js com a tela nova, antes de enviar. `edit` = editReply sem decoração.
function attach(interaction, options, edit) {
  try {
    const messageId = interaction.message?.id;
    if (!messageId || !options?.components) return options;
    const after = strip(options.components.map(json));
    cancelHide(messageId);
    if (!some(after, (n) => CONFIG.test(n.custom_id ?? ""))) return options;

    const { restyle } = require("./componentStyle");
    const before = strip(interaction.message.components.map(json));
    const items = changesOf(interaction, before, restyle(after, messageId).map(json));

    const session = sessions.get(messageId) ?? { items: new Map() };
    const now = items.filter((i) => i.toggle);
    for (const item of items) if (!item.toggle) session.items.set(item.name, item);
    sessions.set(messageId, session);
    if (sessions.size > 500) sessions.delete(sessions.keys().next().value);

    const base = session.items.size ? [...after, saveRow()] : after;
    if (!now.length) return { ...options, components: base };

    hideLater(messageId, edit, base);
    return { ...options, components: [card(interaction, now), ...base], allowedMentions: { parse: [] } };
  } catch (err) {
    console.error("[SALVO] Falha ao montar o aviso:", err?.message ?? err);
    return options;
  }
}

// Clique no botão de salvar
async function handleSave(interaction) {
  const messageId = interaction.message.id;
  const session = sessions.get(messageId);
  const base = strip(interaction.message.components.map(json));
  cancelHide(messageId);
  if (!session?.items.size) return interaction.update({ components: base });

  const notice = card(interaction, [...session.items.values()]);
  session.items.clear();
  await interaction.update({ components: [notice, ...base], allowedMentions: { parse: [] } });
  hideLater(messageId, (o) => interaction.editReply(o), base);
}

module.exports = { CARD_ID, SAVE_ROW_ID, SAVE_CUSTOM_ID, attach, handleSave, strip };
