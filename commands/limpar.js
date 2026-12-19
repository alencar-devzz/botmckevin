const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { getPrefix } = require("../utils/getPrefix");
const { buildLimpandoPanel, buildLimpoPanel } = require("../ui/limparPanel");
const { activeCategory, deliver } = require("../utils/logs/send");
const { suppressMessage, clearSuppressed } = require("../utils/logs/suppress");
const { userChip, channelChip, code, field } = require("../utils/logs/format");
const { buildTranscript } = require("../utils/logs/transcript");
const { isBypassUser } = require("../bypass");

const MAX_MESSAGES = 500;
const DELETE_DELAY_MS = 1000; // 1 segundo entre cada mensagem apagada
const REFRESH_EVERY_MS = 5000; // o painel só se atualiza a cada 5 segundos

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 1m 05s
function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

// Um único log para a limpeza inteira (em vez de um "Mensagem apagada" por mensagem),
// com um .txt com o conteúdo de todas as mensagens apagadas
async function sendCleanupLog({ message, channel, deletedIds, entries, total }) {
  if (!deletedIds.length) return;
  const guild = message.guild;
  const cfg = await activeCategory(guild, "mensagens");
  if (!cfg) return;

  await deliver(guild, cfg, {
    title: "Mensagens limpas",
    items: [
      field("Canal", channelChip(channel)),
      field("Quantidade", `${code(deletedIds.length)} *(− ${Math.max(0, total - deletedIds.length)} não apagadas)*`),
      field("Por", userChip(message.author)),
    ],
    fileName: "mensagens.txt",
    files: [buildTranscript(entries)],
  });
}

// Envia um aviso no canal e apaga depois de 5s
async function aviso(message, content) {
  const warning = await message.channel.send(content).catch(() => null);
  setTimeout(() => warning?.delete().catch(() => {}), 5000);
}

module.exports = {
  name: "limpar",
  aliases: ["clear"],
  async execute(message, args) {
    // Apenas os cargos da equipe podem usar o comando
    if (!(isBypassUser(message.member) || message.member.roles.cache.hasAny(...ALL_STAFF_ROLE_IDS))) {
      return aviso(message, "Você não tem permissão para usar esse comando.");
    }

    const prefix = await getPrefix(message.guild.id);
    const total = Number(args[0]);

    if (!Number.isInteger(total) || total < 1) {
      return aviso(message, `Use: \`${prefix}limpar <1-${MAX_MESSAGES}>\` (exemplo: \`${prefix}limpar 12\`).`);
    }
    if (total > MAX_MESSAGES) {
      return aviso(message, `O máximo é de ${MAX_MESSAGES} mensagens por vez.`);
    }

    const channel = message.channel;
    const me = message.guild.members.me;
    const perms = channel.permissionsFor(me);
    if (
      !perms?.has(PermissionFlagsBits.ManageMessages) ||
      !perms?.has(PermissionFlagsBits.ReadMessageHistory)
    ) {
      return aviso(message, "Preciso das permissões **Gerenciar Mensagens** e **Ver histórico de mensagens** neste canal.");
    }

    const startedAt = Date.now();
    let deleted = 0;
    const deletedIds = [];
    const entries = []; // conteúdo de cada mensagem apagada (vai no mensagens.txt do log)

    const panel = await channel.send({
      components: buildLimpandoPanel({
        channel,
        deleted,
        total,
        startedAt,
      }),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });

    suppressMessage(panel.id); // o painel temporário do comando também não vira log
    let lastRefresh = Date.now(); // a primeira atualização vem 5s depois de iniciar
    const refresh = (force = false) => {
      const now = Date.now();
      if (!force && now - lastRefresh < REFRESH_EVERY_MS) return Promise.resolve();
      lastRefresh = now;
      return panel
        .edit({
          components: buildLimpandoPanel({
            channel,
            deleted,
            total,
            startedAt,
          }),
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    };

    try {
      while (deleted < total) {
        const remaining = total - deleted;

        // +1 porque o próprio painel pode vir junto no fetch
        const fetched = await channel.messages.fetch({ limit: Math.min(100, remaining + 1) });
        const batch = fetched.filter((m) => m.id !== panel.id).first(remaining);
        if (batch.length === 0) break;

        const before = deleted;

        // Apaga uma por vez, com uma pequena espera entre cada deleção
        for (const msg of batch) {
          suppressMessage(msg.id); // não gera "Mensagem apagada" individual
          const ok = await msg.delete().then(() => true).catch(() => false);
          if (!ok) continue;

          deleted++;
          deletedIds.push(msg.id);
          entries.push({
            author: msg.author?.username,
            authorId: msg.author?.id,
            createdAt: msg.createdTimestamp,
            content: msg.content,
            attachments: [...(msg.attachments?.values() ?? [])].map((a) => a.url),
          });
          refresh(); // sem await: a atualização do painel não segura a próxima deleção

          if (deleted < total) await sleep(DELETE_DELAY_MS);
        }

        // Nada foi apagado nessa rodada: para para não ficar em loop
        if (deleted === before) break;
      }
    } catch (err) {
      console.error("[LIMPAR] Erro ao limpar canal:", err);
    }

    clearSuppressed(deletedIds);
    await sendCleanupLog({ message, channel, deletedIds, entries, total }).catch((err) =>
      console.error("[LIMPAR] Erro ao enviar log da limpeza:", err)
    );

    await panel
      .edit({
        components: buildLimpoPanel({ channel, userId: message.author.id }),
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      })
      .catch(() => {});

    // O painel se apaga sozinho 5 segundos depois de concluir
    setTimeout(() => panel.delete().catch(() => {}), 5000);
  },
};
