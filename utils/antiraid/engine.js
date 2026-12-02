const { AuditLogEvent } = require("discord.js");
const { sendModuleAlert, code } = require("./alert");
const { getAntiRaidConfig } = require("./store");
const { CORE_ACTIONS, PUNISHMENTS } = require("./defaults");
const { restoreMany, cleanupMany } = require("./structure");

// Núcleo do Anti-Raid: conta ações em massa feitas por uma mesma pessoa/bot
// (lidas em tempo real do registro de auditoria, via hub) e responde conforme o painel.
//
// Duas velocidades de reação:
//  - Humano: só dispara depois de bater o limite configurado na janela (evita punir staff
//    fazendo faxina normal de vez em quando).
//  - Bot (qualquer conta de aplicativo): em ações estruturais destrutivas (channelCreate/Delete,
//    roleCreate/Delete, webhookCreate) dispara JÁ NA PRIMEIRA, porque não existe cenário legítimo
//    de um bot fazendo isso sem ser raid — essas ações ficam em core.fastActions.
//
// Depois de punir, o núcleo chama restoreMany (recria o que foi apagado) ou cleanupMany (apaga
// o lixo que o invasor criou), usando os ids reais das entradas de auditoria que bateram o gatilho.

// Tipo de entrada do registro de auditoria -> chave usada no painel (CORE_ACTIONS)
const ENTRY_ACTION = {
  [AuditLogEvent.ChannelDelete]: "channelDelete",
  [AuditLogEvent.ChannelCreate]: "channelCreate",
  [AuditLogEvent.RoleDelete]: "roleDelete",
  [AuditLogEvent.RoleCreate]: "roleCreate",
  [AuditLogEvent.WebhookCreate]: "webhookCreate",
  [AuditLogEvent.MemberBanAdd]: "ban",
  [AuditLogEvent.MemberKick]: "kick",
};

// Ações em que a resposta é "restaurar o que sumiu" (ao invés de "limpar o que apareceu")
const RESTORE_ACTIONS = new Set(["channelDelete", "roleDelete"]);
// Ações em que a resposta é "limpar o lixo criado pelo invasor"
const CLEANUP_ACTIONS = new Set(["channelCreate", "roleCreate", "webhookCreate"]);

const hits = new Map(); // "guild:autor:acao" -> [{ at, targetId }]
const cooldown = new Map(); // "guild:autor" -> timestamp do último disparo
const COOLDOWN_MS = 30_000;

async function isExempt(guild, cfg, executorId) {
  if (executorId === guild.client.user.id || executorId === guild.ownerId) return true;
  if (cfg.core.exemptUsers.includes(executorId)) return true;
  if (!cfg.core.exemptRoles.length) return false;
  const member = await guild.members.fetch(executorId).catch(() => null);
  return !!member?.roles.cache.hasAny(...cfg.core.exemptRoles);
}

// Descobre se quem fez a ação é uma conta de bot/aplicativo, sem bater na API se já tiver em cache
async function isBotExecutor(guild, entry) {
  if (typeof entry.executor?.bot === "boolean") return entry.executor.bot;
  const member = await guild.members.fetch(entry.executorId).catch(() => null);
  if (member) return !!member.user?.bot;
  const user = await guild.client.users.fetch(entry.executorId).catch(() => null);
  return !!user?.bot;
}

// Aplica a punição escolhida e devolve um texto com o resultado
async function punish(guild, executorId, punishment) {
  if (punishment === "none") return "Nenhuma punição configurada.";
  const reason = "Anti-Raid: ações em massa";
  const member = await guild.members.fetch(executorId).catch(() => null);

  if (!member) {
    if (punishment === "ban") {
      const ok = await guild.members.ban(executorId, { reason }).then(() => true).catch(() => false);
      return ok ? "Autor já tinha saído; banido." : "Autor já tinha saído e o banimento falhou.";
    }
    return "Autor já não está no servidor.";
  }

  if (punishment === "ban") {
    const ok = await member.ban({ reason }).then(() => true).catch(() => false);
    return ok ? "Autor banido." : "Não consegui banir (cargo dele acima do meu?).";
  }

  // strip e kick começam removendo os cargos
  const removable = member.roles.cache.filter((r) => r.id !== guild.id && !r.managed && r.editable);
  let stripped = false;
  if (removable.size) {
    stripped = await member.roles.remove(removable, reason).then(() => true).catch(() => false);
  }

  if (punishment === "kick") {
    const ok = await member.kick(reason).then(() => true).catch(() => false);
    return ok ? "Cargos removidos e autor expulso." : "Não consegui expulsar (cargo dele acima do meu?).";
  }

  if (stripped) return `${removable.size} cargo(s) removido(s).`;
  return removable.size ? "Não consegui remover os cargos." : "Não havia cargos que eu pudesse remover.";
}

// Depois de punir: restaura (canais/cargos apagados) ou limpa (canais/cargos/webhooks criados)
// com base nos ids recolhidos nas entradas que dispararam o gatilho.
async function remediate(guild, action, targetIds) {
  if (!targetIds.length) return null;

  if (action === "channelDelete") return restoreMany(guild, { channelIds: targetIds });
  if (action === "roleDelete") return restoreMany(guild, { roleIds: targetIds });
  if (action === "channelCreate") return cleanupMany(guild, { channelIds: targetIds });
  if (action === "roleCreate") return cleanupMany(guild, { roleIds: targetIds });
  if (action === "webhookCreate") return cleanupMany(guild, { webhookIds: targetIds });
  return null;
}

// Dispara a punição + remediação e manda o alerta. `list` é o histórico de hits que bateu o gatilho.
async function trigger(guild, cfg, action, executorId, list, { instant = false } = {}) {
  const coolKey = `${guild.id}:${executorId}`;
  const now = Date.now();
  if (now - (cooldown.get(coolKey) ?? 0) < COOLDOWN_MS) return;
  cooldown.set(coolKey, now);
  hits.delete(`${guild.id}:${executorId}:${action}`);

  const { core } = cfg;
  const live = core.mode === "live";
  const result = live ? await punish(guild, executorId, core.punishment) : "Nada foi aplicado (modo teste).";

  const targetIds = [...new Set(list.map((h) => h.targetId).filter(Boolean))];
  const fixResult = live && (RESTORE_ACTIONS.has(action) || CLEANUP_ACTIONS.has(action))
    ? await remediate(guild, action, targetIds).catch((err) => `erro ao tentar consertar: ${err.message}`)
    : null;

  await sendModuleAlert(guild, cfg, null, {
    system: "Anti-Raid",
    action: live ? "Punição aplicada" : "Simulação (modo teste)",
    author: executorId,
    color: live ? 0xff0000 : 0xffffff,
    fields: [
      ["Ação", CORE_ACTIONS[action]],
      [
        "Gatilho",
        instant
          ? `${code("reação imediata")} (conta de bot em ação estrutural)`
          : `${code(`${list.length} ações em ${core.windowSec}s`)} (limite ${core.limit})`,
      ],
      ["Punição configurada", PUNISHMENTS[core.punishment].label],
      ["Resultado", result],
      ...(fixResult ? [[RESTORE_ACTIONS.has(action) ? "Restauração" : "Limpeza", fixResult]] : []),
    ],
  });
}

// Chamado pelo hub (events/antiRaidAudit.js) para cada entrada que bater com ENTRY_ACTION
async function trackEntry(entry, guild) {
  const action = ENTRY_ACTION[entry.action];
  if (!action) return;

  const cfg = await getAntiRaidConfig(guild.id);
  const { core } = cfg;
  if (!core.enabled || !core.actions.includes(action)) return;

  const executorId = entry.executorId;
  if (!executorId || (await isExempt(guild, cfg, executorId))) return;

  const key = `${guild.id}:${executorId}:${action}`;
  const now = Date.now();
  const hit = { at: now, targetId: entry.targetId ?? null };

  // Bot + ação estrutural listada em fastActions: dispara JÁ NA PRIMEIRA, sem esperar limite
  if (core.fastActions?.includes(action) && (await isBotExecutor(guild, entry))) {
    await trigger(guild, cfg, action, executorId, [hit], { instant: true });
    return;
  }

  const list = (hits.get(key) ?? []).filter((h) => now - h.at < core.windowSec * 1000);
  list.push(hit);
  hits.set(key, list);

  if (list.length < core.limit) return;
  await trigger(guild, cfg, action, executorId, list);
}

module.exports = { trackEntry, ENTRY_ACTION, punish };
