const { PermissionFlagsBits } = require("discord.js");
const AusentesState = require("../../database/models/AusentesState");
const { getAusentesConfig } = require("./store");
const { activeCategory, deliver } = require("../logs/send");
const { userChip, channelChip, code, field, group, humanDuration, permName } = require("../logs/format");

// ---------------------------------------------------------------------------
// CANAL DE AUSENTES (canal de voz AFK)
//
// Quem entra no canal escolhido em /menu > Comunidade e interação > Canal de ausentes fica com o
// microfone e/ou o áudio bloqueados (mute e deaf de SERVIDOR: a pessoa não consegue desfazer sozinha).
// Ao sair, o estado que ela tinha antes volta (quem já estava silenciado por um moderador continua).
//
// O Discord só deixa mudar mute/deaf de quem está em call. Se a pessoa sai direto da call com o bloqueio
// ligado, o registro fica "pendente" (AusentesState.pending) e o bloqueio é tirado assim que ela entrar
// em qualquer outra call.
// ---------------------------------------------------------------------------

const NOT_IN_VOICE = 40032; // "Target user is not connected to voice"

const timers = new Map(); // guildId:userId -> timeout (desconectar por tempo)
const timeoutMarks = new Map(); // guildId:userId -> minutos (a saída foi por tempo, vai no log)
const queues = new Map(); // guildId:userId -> promessa (um evento por pessoa por vez)

const keyOf = (guildId, userId) => `${guildId}:${userId}`;

// Executa uma tarefa por pessoa em fila: entrar e sair rápido não embaralha o estado salvo
function serial(key, fn) {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(fn);
  queues.set(key, next);
  next
    .finally(() => {
      if (queues.get(key) === next) queues.delete(key);
    })
    .catch(() => {});
  return next;
}

// ---------- utilidades ----------

function isExempt(cfg, member) {
  if (cfg.exemptRoles.length && member.roles.cache.hasAny(...cfg.exemptRoles)) return true;
  if (cfg.exemptAdmins) {
    if (member.guild.ownerId === member.id) return true;
    if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  }
  return false;
}

// Permissões que o bot precisa ter no canal de ausentes (nomes em português, para o painel e o log)
function botIssues(guild, channel, cfg) {
  const me = guild.members.me;
  if (!me || !channel) return [];
  const perms = channel.permissionsFor(me);
  if (!perms) return [];

  const missing = [];
  if (!perms.has(PermissionFlagsBits.ViewChannel)) missing.push("ViewChannel");
  if (cfg.blockMic && !perms.has(PermissionFlagsBits.MuteMembers)) missing.push("MuteMembers");
  if (cfg.blockAudio && !perms.has(PermissionFlagsBits.DeafenMembers)) missing.push("DeafenMembers");
  if (cfg.disconnectAfter > 0 && !perms.has(PermissionFlagsBits.MoveMembers)) missing.push("MoveMembers");
  return missing.map(permName);
}

async function editMember(member, patch, reason) {
  try {
    await member.edit({ ...patch, reason });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      notInVoice: err?.code === NOT_IN_VOICE,
      noPermission: err?.code === 50013,
      error: err,
    };
  }
}

// ---------- logs ----------

async function sendLog(guild, member, spec) {
  try {
    const logCfg = await activeCategory(guild, "ausentes", member.user.bot);
    if (!logCfg) return;
    await deliver(guild, logCfg, { thumbnail: member.displayAvatarURL(), ...spec });
  } catch (err) {
    console.error("[AUSENTES] Erro ao enviar o log:", err.message);
  }
}

function logJoin(guild, member, channel, info) {
  const lines = [
    field("Canal", channelChip(channel)),
    field("Microfone", info.mic),
    field("Áudio", info.audio),
  ];
  if (info.note) lines.push(field("Observação", info.note));
  return sendLog(guild, member, {
    title: "Membro entrou no canal de ausentes",
    items: [group("Usuário", [userChip(member.user)]), group("Detalhes", lines)],
  });
}

function logLeave(guild, member, channel, info) {
  const lines = [field("Canal", channelChip(channel))];
  if (info.duration) lines.push(field("Tempo no canal", code(humanDuration(info.duration))));
  lines.push(field("Destino", info.to ? channelChip(info.to) : code("Saiu das calls")));
  if (info.released === true) lines.push(field("Restrições", "Removidas"));
  if (info.released === false) lines.push(field("Restrições", "Saem quando a pessoa entrar em outra call"));
  if (info.timeout) lines.push(field("Motivo", `Desconectada ao passar de ${code(`${info.timeout} min`)} no canal`));
  return sendLog(guild, member, {
    title: "Membro saiu do canal de ausentes",
    items: [group("Usuário", [userChip(member.user)]), group("Detalhes", lines)],
  });
}

// ---------- tempo máximo no canal ----------

function clearTimer(guildId, userId) {
  const key = keyOf(guildId, userId);
  const timer = timers.get(key);
  if (timer) clearTimeout(timer);
  timers.delete(key);
}

function scheduleTimer(guild, userId, cfg, joinedAt) {
  clearTimer(guild.id, userId);
  if (!cfg.disconnectAfter) return;

  const limit = cfg.disconnectAfter * 60_000;
  const delay = Math.max(1000, new Date(joinedAt).getTime() + limit - Date.now());
  const timer = setTimeout(() => fireTimer(guild, userId).catch(() => {}), delay);
  timer.unref?.();
  timers.set(keyOf(guild.id, userId), timer);
}

async function fireTimer(guild, userId) {
  timers.delete(keyOf(guild.id, userId));

  const cfg = await getAusentesConfig(guild.id);
  if (!cfg.enabled || !cfg.channelId || !cfg.disconnectAfter) return;

  const member = guild.members.cache.get(userId);
  if (!member || member.voice?.channelId !== cfg.channelId) return;

  // O tempo pode ter sido aumentado depois que o timer foi criado: reagenda em vez de desconectar cedo
  const doc = await AusentesState.findOne({ guildId: guild.id, userId }).lean();
  if (doc?.joinedAt) {
    const left = new Date(doc.joinedAt).getTime() + cfg.disconnectAfter * 60_000 - Date.now();
    if (left > 5000) return scheduleTimer(guild, userId, cfg, doc.joinedAt);
  }

  const key = keyOf(guild.id, userId);
  timeoutMarks.set(key, cfg.disconnectAfter);
  setTimeout(() => timeoutMarks.delete(key), 15_000).unref?.();
  try {
    await member.voice.disconnect(`Canal de ausentes: passou de ${cfg.disconnectAfter} min no canal`);
  } catch (err) {
    timeoutMarks.delete(key);
    console.error("[AUSENTES] Não consegui desconectar:", err.message);
  }
}

// ---------- bloquear e liberar ----------

// Deixa a pessoa exatamente como a configuração manda (mic/áudio). Só chama o Discord se algo mudou.
async function applyLock(member, voice, cfg, { fresh }) {
  const { guild } = member;
  const userId = member.id;
  const doc = await AusentesState.findOne({ guildId: guild.id, userId });

  const prevMute = doc ? doc.prevMute : Boolean(voice.serverMute);
  const prevDeaf = doc ? doc.prevDeaf : Boolean(voice.serverDeaf);
  const wantMute = cfg.blockMic ? true : prevMute;
  const wantDeaf = cfg.blockAudio ? true : prevDeaf;

  const patch = {};
  if (Boolean(voice.serverMute) !== wantMute) patch.mute = wantMute;
  if (Boolean(voice.serverDeaf) !== wantDeaf) patch.deaf = wantDeaf;

  if (Object.keys(patch).length) {
    const result = await editMember(member, patch, "Canal de ausentes: bloqueio de microfone e áudio");
    if (!result.ok) return { ...result, doc };
  }

  const saved = await AusentesState.findOneAndUpdate(
    { guildId: guild.id, userId },
    {
      $set: {
        channelId: voice.channelId,
        prevMute,
        prevDeaf,
        setMute: cfg.blockMic,
        setDeaf: cfg.blockAudio,
        pending: false,
        ...(fresh || !doc?.joinedAt ? { joinedAt: new Date() } : {}),
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );
  return { ok: true, doc: saved };
}

// Devolve o microfone/áudio que a pessoa tinha. Retorna true se ficou tudo certo.
async function restore(member, doc, reason) {
  const voice = member.voice;
  const patch = {};
  if (doc.setMute && Boolean(voice?.serverMute) !== doc.prevMute) patch.mute = doc.prevMute;
  if (doc.setDeaf && Boolean(voice?.serverDeaf) !== doc.prevDeaf) patch.deaf = doc.prevDeaf;

  if (Object.keys(patch).length) {
    const result = await editMember(member, patch, reason);
    if (!result.ok) {
      if (!result.noPermission && !result.notInVoice) console.error("[AUSENTES] Erro ao liberar:", result.error?.message);
      return false;
    }
  }
  await AusentesState.deleteOne({ _id: doc._id });
  return true;
}

// ---------- eventos ----------

async function handleVoiceUpdate(oldState, newState) {
  const guild = newState.guild ?? oldState.guild;
  const member = newState.member ?? oldState.member;
  if (!guild || !member) return;

  const cfg = await getAusentesConfig(guild.id);
  const afkId = cfg.channelId;

  const wasIn = Boolean(afkId) && oldState.channelId === afkId;
  const isIn = Boolean(afkId) && cfg.enabled && newState.channelId === afkId;
  const moved = oldState.channelId !== newState.channelId;
  const locking = !member.user.bot; // bots nunca são bloqueados

  // Mute, câmera, transmissão... dentro da própria call
  if (!moved) {
    if (!isIn || !locking || isExempt(cfg, member)) return;
    // Caminho rápido: já está como deve estar, não precisa nem consultar o banco
    const okMute = !cfg.blockMic || newState.serverMute;
    const okDeaf = !cfg.blockAudio || newState.serverDeaf;
    if (okMute && okDeaf) return;
    return serial(keyOf(guild.id, member.id), () => applyLock(member, newState, cfg, { fresh: false }));
  }

  // Só mexe em quem é do sistema; o resto passa direto
  if (!isIn && !wasIn && !locking) return;

  return serial(keyOf(guild.id, member.id), async () => {
    // ---------- entrou no canal de ausentes ----------
    if (isIn) {
      const channel = newState.channel;
      const exempt = locking && isExempt(cfg, member);
      const info = { mic: "Livre", audio: "Livre" };

      if (!locking) {
        info.note = "Bot (não é bloqueado)";
      } else if (exempt) {
        info.note = "Pessoa isenta do bloqueio";
      } else {
        // Se ficou um bloqueio pendente de uma saída anterior, ele vale de novo (o estado "antes" é mantido)
        const result = await applyLock(member, newState, cfg, { fresh: true });
        if (result.ok) {
          info.mic = cfg.blockMic ? "Bloqueado" : "Livre";
          info.audio = cfg.blockAudio ? "Bloqueado" : "Livre";
          scheduleTimer(guild, member.id, cfg, result.doc.joinedAt);
        } else {
          const missing = botIssues(guild, channel, cfg);
          info.mic = cfg.blockMic ? "Não consegui bloquear" : "Livre";
          info.audio = cfg.blockAudio ? "Não consegui bloquear" : "Livre";
          info.note = missing.length
            ? `Faltam permissões ao bot: ${missing.join(", ")}`
            : "O Discord recusou a alteração (confira as permissões do bot)";
        }
      }

      if (cfg.enabled && cfg.logJoin) await logJoin(guild, member, channel, info);
      return;
    }

    // ---------- não está no canal de ausentes (saiu dele ou entrou em outra call) ----------
    const doc = locking ? await AusentesState.findOne({ guildId: guild.id, userId: member.id }) : null;
    let released = null;

    if (doc) {
      clearTimer(guild.id, member.id);
      if (newState.channelId) {
        released = await restore(member, doc, "Canal de ausentes: saiu do canal, liberando microfone e áudio");
      } else {
        // Saiu das calls com o bloqueio ligado: o Discord não deixa alterar agora, fica pendente
        await AusentesState.updateOne({ _id: doc._id }, { $set: { pending: true } });
        released = false;
      }
    }

    if (wasIn && cfg.enabled && cfg.logLeave) {
      const key = keyOf(guild.id, member.id);
      const timeout = timeoutMarks.get(key) ?? null;
      timeoutMarks.delete(key);
      await logLeave(guild, member, oldState.channel, {
        duration: doc?.joinedAt ? Date.now() - new Date(doc.joinedAt).getTime() : null,
        to: newState.channel,
        released,
        timeout,
      });
    }
  });
}

// Reaplica a configuração em todo mundo: quem está no canal é bloqueado/ajustado e quem não deveria estar
// bloqueado é liberado. Roda ao ligar o bot e sempre que a configuração muda no /menu.
async function syncGuild(guild) {
  const cfg = await getAusentesConfig(guild.id);
  const afk = cfg.enabled && cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;
  const inside = new Set();

  if (afk?.isVoiceBased()) {
    for (const member of afk.members.values()) {
      if (member.user.bot) continue;
      inside.add(member.id);

      await serial(keyOf(guild.id, member.id), async () => {
        const doc = await AusentesState.findOne({ guildId: guild.id, userId: member.id });
        if (isExempt(cfg, member)) {
          if (doc) await restore(member, doc, "Canal de ausentes: pessoa isenta");
          clearTimer(guild.id, member.id);
          return;
        }
        const result = await applyLock(member, member.voice, cfg, { fresh: false });
        if (result.ok) scheduleTimer(guild, member.id, cfg, result.doc.joinedAt);
      }).catch((err) => console.error("[AUSENTES] Erro ao sincronizar membro:", err.message));
    }
  }

  // Quem ficou com bloqueio mas não está (mais) no canal
  const docs = await AusentesState.find({ guildId: guild.id });
  for (const doc of docs) {
    if (inside.has(doc.userId)) continue;

    await serial(keyOf(guild.id, doc.userId), async () => {
      const member =
        guild.members.cache.get(doc.userId) ?? (await guild.members.fetch(doc.userId).catch(() => null));
      clearTimer(guild.id, doc.userId);

      if (!member) {
        await AusentesState.deleteOne({ _id: doc._id }); // saiu do servidor: o Discord já limpou tudo
        return;
      }
      if (member.voice?.channelId) {
        await restore(member, doc, "Canal de ausentes: bloqueio removido");
      } else if (!doc.pending) {
        await AusentesState.updateOne({ _id: doc._id }, { $set: { pending: true } });
      }
    }).catch((err) => console.error("[AUSENTES] Erro ao liberar membro:", err.message));
  }
}

// Libera todo mundo que o sistema bloqueou (botão "Liberar todos")
async function releaseAll(guild) {
  const docs = await AusentesState.find({ guildId: guild.id });
  let released = 0;
  let pending = 0;

  for (const doc of docs) {
    await serial(keyOf(guild.id, doc.userId), async () => {
      const member =
        guild.members.cache.get(doc.userId) ?? (await guild.members.fetch(doc.userId).catch(() => null));
      clearTimer(guild.id, doc.userId);

      if (!member) {
        await AusentesState.deleteOne({ _id: doc._id });
        return;
      }
      if (member.voice?.channelId) {
        if (await restore(member, doc, "Canal de ausentes: liberação manual")) released += 1;
      } else {
        await AusentesState.updateOne({ _id: doc._id }, { $set: { pending: true } });
        pending += 1;
      }
    }).catch((err) => console.error("[AUSENTES] Erro ao liberar membro:", err.message));
  }
  return { released, pending };
}

async function forgetMember(guildId, userId) {
  clearTimer(guildId, userId);
  await AusentesState.deleteOne({ guildId, userId });
}

// Quantas pessoas estão no canal agora
function countInside(guild, cfg) {
  if (!cfg.channelId) return 0;
  const channel = guild.channels.cache.get(cfg.channelId);
  return channel?.members?.filter((m) => !m.user.bot).size ?? 0;
}

module.exports = {
  handleVoiceUpdate,
  syncGuild,
  releaseAll,
  forgetMember,
  botIssues,
  countInside,
};
