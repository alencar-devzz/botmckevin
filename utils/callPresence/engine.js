const { PermissionFlagsBits } = require("discord.js");
const keeper = require("../callKeeper");
const { getCallPresenceConfig, updateCallPresenceConfig, listStatusEnabledGuilds } = require("./store");

// Rotação do status do canal de voz (/menu > Moderação > Presença em call).
//
// A cada X segundos o bot troca o "status do canal" (o texto pequeno que aparece embaixo do nome da call)
// pelo próximo texto da lista, já com os placeholders trocados pelos números atuais.
// Funciona separado do bot ficar conectado na call: só precisa da permissão "Definir status do canal de voz".

const SET_STATUS_PERM = PermissionFlagsBits.SetVoiceChannelStatus ?? 1n << 48n;
const MAX_STATUS_CHARS = 500; // limite do Discord para o status do canal

// Placeholders aceitos (o painel mostra esta lista). {incall} também funciona, como apelido de {in_call}.
const PLACEHOLDERS = [
  { key: "members", description: "total de membros do servidor" },
  { key: "online", description: "membros online agora" },
  { key: "in_call", description: "pessoas em qualquer call do servidor" },
  { key: "channel_members", description: "pessoas na call principal" },
  { key: "boosts", description: "quantidade de boosts do servidor" },
  { key: "server", description: "nome do servidor" },
];

const PLACEHOLDER_REGEX = /\{(members|online|in_call|incall|channel_members|boosts|server)\}/gi;

const fmt = (n) => Number(n || 0).toLocaleString("pt-BR");

// Call principal: a escolhida no painel; se ainda não escolheu, a que o bot já mantinha antes (sistema de call antigo)
function resolveChannelId(guildId, cfg) {
  return cfg?.channelId ?? keeper.getSelectedChannel(guildId) ?? null;
}

// ---------- texto ----------

function renderTemplate(guild, channel, template) {
  const values = {
    members: () => fmt(guild.memberCount),
    online: () => fmt(guild.presences?.cache?.filter((p) => p.status && p.status !== "offline").size ?? 0),
    in_call: () => fmt(guild.voiceStates.cache.filter((vs) => vs.channelId && !vs.member?.user?.bot).size),
    incall: () => values.in_call(),
    channel_members: () => fmt(channel?.members?.filter((m) => !m.user.bot).size ?? 0),
    boosts: () => fmt(guild.premiumSubscriptionCount ?? 0),
    server: () => guild.name,
  };

  return String(template)
    .replace(PLACEHOLDER_REGEX, (_match, key) => values[key.toLowerCase()]())
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- estado em memória ----------

const runtimes = new Map(); // guildId -> estado da rotação

function runtimeOf(guildId) {
  let rt = runtimes.get(guildId);
  if (!rt) {
    rt = {
      index: 0, // próximo texto da lista
      text: null, // último status aplicado
      at: null, // quando foi aplicado
      channelId: null, // canal onde ele foi aplicado
      error: null, // motivo da última falha (some quando der certo)
      timer: null,
      chain: Promise.resolve(), // fila: nunca duas trocas ao mesmo tempo no mesmo servidor
    };
    runtimes.set(guildId, rt);
  }
  return rt;
}

// Cópia só do que o painel mostra
function getRuntime(guildId) {
  const rt = runtimes.get(guildId);
  return { text: rt?.text ?? null, at: rt?.at ?? null, error: rt?.error ?? null };
}

function queue(rt, task) {
  const run = rt.chain.then(task);
  rt.chain = run.catch(() => {});
  return run;
}

function clearTimer(rt) {
  if (rt.timer) clearTimeout(rt.timer);
  rt.timer = null;
}

function describeError(err) {
  switch (err?.code) {
    case 50013:
      return "sem permissão (preciso de Definir status do canal de voz)";
    case 50001:
      return "sem acesso ao canal";
    case 10003:
      return "o canal foi apagado";
    default:
      return String(err?.message ?? err).slice(0, 120);
  }
}

// ---------- API do Discord ----------

function putStatus(guild, channelId, status) {
  return guild.client.rest.put(`/channels/${channelId}/voice-status`, { body: { status } });
}

// Permissões que faltam para o status funcionar naquele canal
function botIssues(guild, channel) {
  const me = guild.members.me;
  const perms = me ? channel.permissionsFor(me) : null;
  if (!perms) return [];

  const missing = [];
  if (!perms.has(PermissionFlagsBits.ViewChannel)) missing.push("Ver canal");
  if (!perms.has(PermissionFlagsBits.Connect)) missing.push("Conectar");
  if (!perms.has(SET_STATUS_PERM)) missing.push("Definir status do canal de voz");
  return missing;
}

// ---------- troca de status ----------

// Aplica o próximo texto da lista agora. Devolve { ok, text?, error? }.
function runOnce(guild) {
  const rt = runtimeOf(guild.id);

  return queue(rt, async () => {
    const cfg = await getCallPresenceConfig(guild.id);
    const channelId = resolveChannelId(guild.id, cfg);
    if (!cfg.statusEnabled) return { ok: false, error: "desligado" };
    if (!channelId) {
      rt.error = "nenhuma call selecionada";
      return { ok: false, error: rt.error };
    }

    const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
    if (!channel?.isVoiceBased()) {
      rt.error = "o canal foi apagado";
      return { ok: false, error: rt.error };
    }

    const template = cfg.statuses[rt.index % cfg.statuses.length];
    rt.index = (rt.index + 1) % cfg.statuses.length;
    const text = renderTemplate(guild, channel, template).slice(0, MAX_STATUS_CHARS);

    // Mesmo texto no mesmo canal: não gasta uma chamada à toa
    if (text === rt.text && rt.channelId === channel.id) {
      rt.error = null;
      return { ok: true, text, unchanged: true };
    }

    try {
      await putStatus(guild, channel.id, text);
      rt.text = text;
      rt.at = Date.now();
      rt.channelId = channel.id;
      rt.error = null;
      return { ok: true, text };
    } catch (err) {
      rt.error = describeError(err);
      console.warn(`[PRESENCA] Não consegui trocar o status da call (${rt.error}).`);
      return { ok: false, error: rt.error };
    }
  });
}

// Agenda a próxima troca (lê a configuração de novo a cada vez, então mudar o tempo vale na hora)
function schedule(guild, intervalSec) {
  const rt = runtimeOf(guild.id);
  clearTimer(rt);

  rt.timer = setTimeout(async () => {
    rt.timer = null;
    try {
      await runOnce(guild);
    } catch (err) {
      console.error("[PRESENCA] Erro ao trocar o status da call:", err.message);
    }

    // Se foi desligado ou reiniciado durante a troca, não agenda de novo
    if (rt.timer) return;
    const cfg = await getCallPresenceConfig(guild.id).catch(() => null);
    if (cfg?.statusEnabled) schedule(guild, cfg.intervalSec);
  }, intervalSec * 1000);
  rt.timer.unref?.();
}

// (Re)inicia a rotação: aplica um status agora e agenda os próximos.
// reset = começa de novo pelo primeiro texto da lista (use depois de editar os textos).
async function restart(guild, { reset = false } = {}) {
  const rt = runtimeOf(guild.id);
  clearTimer(rt);
  if (reset) rt.index = 0;

  const cfg = await getCallPresenceConfig(guild.id);
  if (!cfg.statusEnabled) return { ok: false, error: "desligado" };

  const result = await runOnce(guild);
  // Ainda ligado? (pode ter sido desligado enquanto a troca acontecia)
  if (!rt.timer) schedule(guild, cfg.intervalSec);
  return result;
}

// Troca para o próximo texto agora e reinicia a contagem do tempo
async function nextNow(guild) {
  const rt = runtimeOf(guild.id);
  clearTimer(rt);
  const cfg = await getCallPresenceConfig(guild.id);
  if (!cfg.statusEnabled) return { ok: false, error: "desligado" };

  const result = await runOnce(guild);
  if (!rt.timer) schedule(guild, cfg.intervalSec);
  return result;
}

// Para a rotação. clear = também apaga o status que o bot colocou no canal.
async function stop(guild, { clear = true } = {}) {
  const rt = runtimeOf(guild.id);
  clearTimer(rt);

  await queue(rt, async () => {
    if (clear && rt.channelId && rt.text !== null) {
      await putStatus(guild, rt.channelId, "").catch((err) =>
        console.warn(`[PRESENCA] Não consegui limpar o status da call (${describeError(err)}).`)
      );
    }
    rt.text = null;
    rt.at = null;
    rt.channelId = null;
    rt.error = null;
    rt.index = 0;
  });
}

// A call principal mudou: limpa o status do canal antigo e, se a rotação estiver ligada, começa no novo
async function moveChannel(guild, newChannelId) {
  const rt = runtimeOf(guild.id);

  if (rt.channelId && rt.channelId !== newChannelId) {
    clearTimer(rt);
    await queue(rt, async () => {
      await putStatus(guild, rt.channelId, "").catch(() => {});
      rt.text = null;
      rt.at = null;
      rt.channelId = null;
    });
  }

  const cfg = await getCallPresenceConfig(guild.id);
  if (cfg.statusEnabled) await restart(guild);
}

// O bot foi movido para outra call por alguém (chamado pelo utils/callKeeper.js):
// a call principal passa a ser a nova.
async function onBotMoved(guild, channelId) {
  const cfg = await getCallPresenceConfig(guild.id);
  if (cfg.channelId !== channelId) await updateCallPresenceConfig(guild.id, { channelId });
  await moveChannel(guild, channelId);
}

// Ao iniciar o bot: retoma a rotação dos servidores que estavam com ela ligada
async function initAll(client) {
  const guildIds = await listStatusEnabledGuilds();
  let started = 0;

  for (const guildId of guildIds) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    started++;
    restart(guild).catch((err) => console.error("[PRESENCA] Erro ao iniciar a rotação:", err.message));
  }

  console.log(`[PRESENCA] Rotação de status da call retomada em ${started} servidor(es).`);
}

module.exports = {
  PLACEHOLDERS,
  resolveChannelId,
  renderTemplate,
  getRuntime,
  botIssues,
  restart,
  nextNow,
  stop,
  moveChannel,
  onBotMoved,
  initAll,
};
