const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const store  = require("../utils/eventoMoedas/store");
const engine = require("../utils/eventoMoedas/engine");
const msgStore = require("../utils/msgBuilder/store");
const { parseEmoji } = require("../utils/msgBuilder/render");
const { TARGETS, LIMITS, MAX_DELAY, COINS_LIMIT } = require("../utils/eventoMoedas/defaults");
const { parseDuration, formatDuration } = require("../utils/eventoMoedas/time");
const ui = require("../ui/eventoMoedas");
const modals = require("../ui/eventoMoedasModals");

const V2        = MessageFlags.IsComponentsV2;
const EPHEMERAL = MessageFlags.Ephemeral;
const LINK = /^https?:\/\/\S+$/i;

// Dono dos arquivos de imagem do sistema (separado do rascunho do n!msg de cada pessoa)
const ASSET_OWNER = "evento-moedas";

const isStaff = (i) =>
  Boolean(
    i.member?.permissions.has(PermissionFlagsBits.Administrator) ||
    i.member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS)
  );

// Atualiza a mensagem do painel (botão/select: update · modal ou resposta já adiada: editReply)
const show = (interaction, components) =>
  interaction.deferred || interaction.replied
    ? interaction.editReply({ components })
    : interaction.update({ components });

// Aviso só para quem clicou
const warn = (interaction, msg) => {
  const payload = { components: ui.noticeView("Aviso", msg), flags: V2 | EPHEMERAL };
  return (interaction.deferred || interaction.replied ? interaction.followUp(payload) : interaction.reply(payload)).catch(() => {});
};

const homeOf = async (interaction, tab) => {
  const config = await store.getConfig(interaction.guild.id);
  return ui.homeView(config, interaction.guild, tab);
};

// Qual lista de 25 emojis do servidor aparece no modal (por pessoa)
const emojiPages = new Map(); // `${guildId}:${userId}` -> página
const pageKey = (i) => `${i.guild.id}:${i.user.id}`;
const emojiPage = (i) => {
  const pages = Math.max(1, Math.ceil(modals.serverEmojis(i.guild).length / modals.PAGE_SIZE));
  return Math.min(emojiPages.get(pageKey(i)) ?? 0, pages - 1);
};
const emojiScreen = async (interaction) =>
  ui.emojiView(await store.getConfig(interaction.guild.id), { page: emojiPage(interaction), total: modals.serverEmojis(interaction.guild).length });

// ---- abrir o painel pelo /menu ----

async function openEventoMoedasPanel(interaction) {
  if (!isStaff(interaction)) {
    return interaction.update({
      components: ui.noticeView("Sem permissão", "Só a equipe pode configurar o Evento de Moedas."),
    });
  }
  return interaction.update({ components: await homeOf(interaction) });
}

// ---- botões (customId: "em:<ação>") ----

async function handleEventoMoedasButton(interaction) {
  if (!isStaff(interaction)) {
    return interaction.reply({
      components: ui.noticeView("Sem permissão", "Só a equipe pode usar isso."),
      flags: V2 | EPHEMERAL,
    });
  }

  const action = interaction.customId.slice("em:".length);
  const guildId = interaction.guild.id;

  // Editor das mensagens: em:ed:<alvo>:<ação>
  if (action.startsWith("ed:")) return handleEditorButton(interaction, action.slice("ed:".length));

  switch (action) {
    case "home":
      return show(interaction, await homeOf(interaction));

    case "toggle": {
      const config = await store.getConfig(guildId);
      const next = !config.enabled;
      await store.updateConfig(guildId, { enabled: next });
      if (next) engine.startTimer(interaction.client, guildId);
      else engine.stopTimer(guildId);
      return show(interaction, await homeOf(interaction));
    }

    // ---- liga/desliga o comando /carteira ----
    case "carteira": {
      const config = await store.getConfig(guildId);
      await store.updateConfig(guildId, { walletEnabled: config.walletEnabled === false });
      return show(interaction, await homeOf(interaction));
    }

    // ---- emoji de reação ----
    case "emoji":
      return show(interaction, await emojiScreen(interaction));

    case "emoji:pick":
      return interaction.showModal(modals.buildEmojiModal(interaction.guild, emojiPage(interaction)));

    case "emoji:pg:prev":
    case "emoji:pg:next": {
      const delta = action.endsWith("next") ? 1 : -1;
      emojiPages.set(pageKey(interaction), Math.max(0, emojiPage(interaction) + delta));
      return show(interaction, await emojiScreen(interaction));
    }

    case "emoji:reset":
      await store.updateConfig(guildId, { reactionEmoji: "🪙" });
      return show(interaction, await emojiScreen(interaction));

    // ---- comando ----
    case "comando": {
      return show(interaction, ui.comandoView(await store.getConfig(guildId)));
    }

    case "comando:edit": {
      const config = await store.getConfig(guildId);
      return interaction.showModal(modals.buildCommandModal(config.command));
    }

    // ---- telas de escolha ----
    case "canal":
      return show(interaction, ui.canalView(await store.getConfig(guildId), interaction.guild));
    case "intervalo":
      return show(interaction, ui.intervaloView(await store.getConfig(guildId)));
    case "janela":
      return show(interaction, ui.janelaView(await store.getConfig(guildId)));
    case "recompensa":
      return show(interaction, ui.recompensaView(await store.getConfig(guildId)));
    case "recompensa:edit":
      return interaction.showModal(modals.buildRewardModal(await store.getConfig(guildId)));

    // ---- limpeza de mensagens ----
    case "limpeza":
      return show(interaction, ui.limpezaView(await store.getConfig(guildId)));

    case "limp:embed":
    case "limp:win":
    case "limp:trigger": {
      const field = { "limp:embed": "deleteEmbed", "limp:win": "deleteWin", "limp:trigger": "deleteTrigger" }[action];
      const config = await store.getConfig(guildId);
      await store.updateConfig(guildId, { [field]: !config[field] });
      return show(interaction, ui.limpezaView(await store.getConfig(guildId)));
    }

    case "limp:tempos":
      return interaction.showModal(modals.buildTimesModal(await store.getConfig(guildId)));

    default:
      return;
  }
}

// ---- editor das mensagens (estilo n!msg) ----

async function handleEditorButton(interaction, rest) {
  const [target, act] = rest.split(":");
  const T = TARGETS[target];
  if (!T) return;
  const guildId = interaction.guild.id;
  const config = await store.getConfig(guildId);
  const block = store.getBlock(config, target);
  const path = (key) => `${T.field}.${key}`;
  const screen = (view, cfg) => show(interaction, ui.editorView(cfg, target, view));
  const reload = () => store.getConfig(guildId);

  switch (act) {
    // navegação
    case "home":
    case "text":
    case "media":
    case "look":
      return screen(act, config);
    case "back": // Voltar do editor: volta ao resumo
      return screen("home", config);

    // texto
    case "txt":
      return interaction.showModal(modals.buildTextModal(target, block.text));
    case "txtx":
      await store.updateConfig(guildId, { [path("text")]: "" });
      return screen("text", await reload());

    // mídia
    case "img":
    case "thumb":
      return interaction.showModal(modals.buildImageModal(target, act));
    case "imgx":
    case "thumbx": {
      const key = act === "imgx" ? "image" : "thumb";
      await msgStore.dropSources([block[key]]);
      await store.updateConfig(guildId, { [path(key)]: null });
      return screen("media", await reload());
    }

    // tipo da mensagem: Componentes V2 ou embed
    case "mode": // alterna (botão da tela Resumo)
      await store.updateConfig(guildId, { [path("mode")]: block.mode === "embed" ? "v2" : "embed" });
      return screen("home", await reload());
    case "mode_v2":
    case "mode_embed":
      await store.updateConfig(guildId, { [path("mode")]: act === "mode_embed" ? "embed" : "v2" });
      return screen("look", await reload());

    // aparência
    case "hex":
      return interaction.showModal(modals.buildHexModal(target, block.color));
    case "wide":
      await store.updateConfig(guildId, { [path("wide")]: !block.wide });
      return screen("look", await reload());

    // prévia (só para quem clicou, sem marcar ninguém)
    case "prev": {
      let built;
      try {
        built =
          target === "win"
            ? await engine.buildWinMessage(config, {
                mention: `<@${interaction.user.id}>`,
                coins: Math.round((config.coinsMin + config.coinsMax) / 2),
                guildName: interaction.guild.name,
              })
            : await engine.buildEventMessage(config, interaction.guild);
      } catch (err) {
        console.error("[EVENTO MOEDAS] Erro na prévia:", err);
        return warn(interaction, "Não foi possível gerar a prévia.");
      }
      return interaction.reply(engine.toPayload(built, { ephemeral: true, allowedMentions: { parse: [] } })).catch(() => {});
    }

    // restaurar padrão (com confirmação)
    case "reset":
      return show(interaction, ui.editorReset(target));
    case "reset_ok": {
      await msgStore.dropSources([block.image, block.thumb]);
      await store.updateConfig(guildId, { [T.field]: {} });
      return screen("home", await reload());
    }

    default:
      return;
  }
}

// ---- selects (customId: "em:<campo>_pick" e "em:ed:<alvo>:<campo>_pick") ----

async function handleEventoMoedasSelect(interaction) {
  if (!isStaff(interaction)) {
    return interaction.reply({
      components: ui.noticeView("Sem permissão", "Só a equipe pode usar isso."),
      flags: V2 | EPHEMERAL,
    });
  }

  const id = interaction.customId;
  const guildId = interaction.guild.id;
  const value = interaction.values[0];

  // ---- editor das mensagens ----
  if (id.startsWith("em:ed:")) {
    const [, , target, field] = id.split(":");
    const T = TARGETS[target];
    if (!T) return;
    const screen = async (view) => show(interaction, ui.editorView(await store.getConfig(guildId), target, view));
    const path = (key) => `${T.field}.${key}`;

    if (field === "part_pick") {
      return ["home", "text", "media", "look"].includes(value) ? screen(value) : undefined;
    }
    // Select de formato único: "embed" troca o tipo; caixa/solto/só imagem usam Componentes V2 com aquele formato.
    // layout_pick fica na tela Aparência e layout_home na tela Resumo (cada um volta para a própria tela).
    if (field === "layout_pick" || field === "layout_home") {
      if (value === "embed") await store.updateConfig(guildId, { [path("mode")]: "embed" });
      else if (value in msgStore.LAYOUTS) await store.updateConfig(guildId, { [path("mode")]: "v2", [path("layout")]: value });
      else return;
      return screen(field === "layout_home" ? "home" : "look");
    }
    if (field === "color_pick") {
      let color;
      if (value === "default") color = null; // volta à cor padrão (verde no ganhador)
      else if (value === "none") color = T.defaultColor ? "none" : null; // "none" = sem cor de propósito
      else if (value in msgStore.COLORS) color = value;
      else return;
      await store.updateConfig(guildId, { [path("color")]: color });
      return screen("look");
    }
    return;
  }

  switch (id) {
    case "em:tab":
      // "ed:<alvo>" abre direto o editor da mensagem (evento ou ganhador)
      if (value.startsWith("ed:") && TARGETS[value.slice(3)]) {
        return show(interaction, ui.editorView(await store.getConfig(guildId), value.slice(3), "home"));
      }
      return show(interaction, await homeOf(interaction, value));

    case "em:canal_pick":
      await store.updateConfig(guildId, { channelId: value });
      return show(interaction, await homeOf(interaction));

    case "em:intervalo_pick": {
      await store.updateConfig(guildId, { intervalMs: Number(value) });
      const updated = await store.getConfig(guildId);
      // Reinicia o timer com o novo intervalo se o sistema estiver ativo
      if (updated.enabled) {
        engine.stopTimer(guildId);
        engine.startTimer(interaction.client, guildId);
      }
      return show(interaction, await homeOf(interaction));
    }

    case "em:janela_pick":
      await store.updateConfig(guildId, { windowMs: Number(value) });
      return show(interaction, await homeOf(interaction));

    case "em:recompensa_pick": {
      const [min, max] = value.split(":").map(Number);
      await store.updateConfig(guildId, { coinsMin: min, coinsMax: max });
      return show(interaction, await homeOf(interaction));
    }

    default:
      return;
  }
}

// ---- modais (customId: "em:modal:<ação>") ----

// Valor escolhido num select dentro do modal (vazio se nada foi escolhido)
function selectValues(interaction, id) {
  try {
    return interaction.fields.getStringSelectValues(id) ?? [];
  } catch {
    return [];
  }
}

// ID do emoji, emoji do servidor ou emoji padrão -> "<:nome:id>", "<a:nome:id>" ou o próprio unicode
function resolveEmoji(interaction, raw) {
  const value = String(raw ?? "").trim();
  if (/^\d{17,20}$/.test(value)) {
    const found = interaction.guild.emojis.cache.get(value) ?? interaction.client.emojis.cache.get(value);
    if (!found) return { error: "Não achei nenhum emoji com esse ID no servidor. Confira o ID ou escolha um emoji na lista." };
    return { value: `<${found.animated ? "a" : ""}:${found.name}:${found.id}>` };
  }
  const parsed = parseEmoji(value);
  if (parsed.error || !parsed.value) return { error: "Emoji inválido. Digite o ID de um emoji do servidor, `<:nome:id>` ou um emoji padrão." };
  if (typeof parsed.value === "string") return { value: parsed.value };
  return { value: `<${parsed.value.animated ? "a" : ""}:${parsed.value.name}:${parsed.value.id}>` };
}

async function handleEventoMoedasModal(interaction) {
  if (!isStaff(interaction)) {
    return interaction.reply({
      components: ui.noticeView("Sem permissão", "Só a equipe pode usar isso."),
      flags: V2 | EPHEMERAL,
    });
  }

  const key = interaction.customId.slice("em:modal:".length);
  const guildId = interaction.guild.id;
  const field = (id) => interaction.fields.getTextInputValue(id).trim();

  await interaction.deferUpdate(); // baixar arquivos pode demorar

  // ---- emoji de reação ----
  if (key === "emoji") {
    const typed = field("emoji");
    const picked = selectValues(interaction, "server")[0];
    if (!typed && !picked) return warn(interaction, "Digite o ID de um emoji ou escolha um emoji do servidor na lista.");

    const result = resolveEmoji(interaction, typed || picked);
    if (result.error) return warn(interaction, result.error);

    await store.updateConfig(guildId, { reactionEmoji: result.value });
    return show(interaction, await homeOf(interaction));
  }

  // ---- comando ----
  if (key === "cmd") {
    // Texto livre: o que a pessoa digitar aqui é exatamente o que precisa ser digitado no canal
    const cmd = field("name").replace(/\s+/g, " ").slice(0, LIMITS.command);
    if (!cmd) return warn(interaction, "Digite o texto que as pessoas vão enviar para participar.");

    await store.updateConfig(guildId, { command: cmd });
    return show(interaction, await homeOf(interaction));
  }

  // ---- recompensa: mínimo e máximo (máximo vazio = valor fixo) ----
  if (key === "reward") {
    const toInt = (raw) => (/^\s*[\d.,\s]+\s*$/.test(raw) ? Number(raw.replace(/\D/g, "")) : NaN);
    const min = toInt(field("min"));
    const maxRaw = field("max");
    const max = maxRaw ? toInt(maxRaw) : min;

    const bad = (n) => !Number.isInteger(n) || n < COINS_LIMIT.min || n > COINS_LIMIT.max;
    if (bad(min) || bad(max)) {
      return warn(interaction, `Digite só números, entre ${COINS_LIMIT.min.toLocaleString("pt-BR")} e ${COINS_LIMIT.max.toLocaleString("pt-BR")} moedas.`);
    }
    if (max < min) return warn(interaction, "O máximo precisa ser maior ou igual ao mínimo.");

    await store.updateConfig(guildId, { coinsMin: min, coinsMax: max });
    return show(interaction, ui.recompensaView(await store.getConfig(guildId)));
  }

  // ---- tempos da limpeza (campo vazio mantém o valor atual) ----
  if (key === "tempos") {
    const fields = [
      ["first", "closeAfterFirstMs", "Sortear o ganhador após o 1º comando"],
      ["embed", "embedDeleteMs", "Apagar a embed"],
      ["winsend", "winSendDelayMs", "Enviar o ganhador"],
      ["windel", "winDeleteMs", "Apagar a mensagem do ganhador"],
      ["trigger", "triggerDeleteMs", "Apagar a mensagem de quem digitou"],
    ];
    const patch = {};
    for (const [id, column, label] of fields) {
      const raw = field(id);
      if (!raw) continue;
      const ms = parseDuration(raw);
      if (ms === null) return warn(interaction, `Não entendi o tempo de "${label}". Use algo como 0, 10s, 5m ou 1h30m.`);
      if (ms > MAX_DELAY[column]) return warn(interaction, `"${label}" aceita no máximo ${formatDuration(MAX_DELAY[column])}.`);
      patch[column] = ms;
    }
    if (Object.keys(patch).length) await store.updateConfig(guildId, patch);
    return show(interaction, ui.limpezaView(await store.getConfig(guildId)));
  }

  // ---- editor das mensagens: em:modal:ed:<alvo>:<ação> ----
  if (key.startsWith("ed:")) {
    const [, target, act] = key.split(":");
    const T = TARGETS[target];
    if (!T) return;
    const config = await store.getConfig(guildId);
    const block = store.getBlock(config, target);
    const path = (name) => `${T.field}.${name}`;
    const screen = async (view) => show(interaction, ui.editorView(await store.getConfig(guildId), target, view));

    if (act === "text") {
      const value = field("text").slice(0, T.maxText);
      // Texto igual ao padrão = continua usando o padrão (sem copiar para o banco)
      await store.updateConfig(guildId, { [path("text")]: value === T.defaultText.trim() ? "" : value });
      return screen("text");
    }

    if (act === "img" || act === "thumb") {
      const file = interaction.fields.getUploadedFiles("file", false)?.first();
      const link = field("link");

      let source;
      if (file) {
        const saved = await msgStore.saveImage({ guildId, userId: ASSET_OWNER, file });
        if (saved.error) return warn(interaction, saved.error);
        source = saved.source;
      } else if (link) {
        if (!LINK.test(link)) return warn(interaction, "Link inválido. Use um link que começa com http:// ou https://");
        source = link;
      } else {
        return warn(interaction, "Envie uma imagem ou informe o link de uma imagem.");
      }

      const slot = act === "img" ? "image" : "thumb";
      const old = block[slot];
      await store.updateConfig(guildId, { [path(slot)]: source });
      if (old && old !== source) await msgStore.dropSources([old]);
      return screen("media");
    }

    if (act === "hex") {
      const hex = msgStore.parseHex(field("hex"));
      if (!hex) return warn(interaction, "Cor inválida. Use o formato #RRGGBB ou #RGB.");
      await store.updateConfig(guildId, { [path("color")]: hex });
      return screen("look");
    }
  }
}

module.exports = {
  openEventoMoedasPanel,
  handleEventoMoedasButton,
  handleEventoMoedasSelect,
  handleEventoMoedasModal,
};
