const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { getPrefix } = require("../utils/getPrefix");
const { buildLimpandoPanel, buildLimpoPanel } = require("../ui/limparPanel");
const { activeCategory, deliver } = require("../utils/logs/send");
const { suppressMessage, clearSuppressed } = require("../utils/logs/suppress");
const { userChip, channelChip, code, field } = require("../utils/logs/format");
const { buildTranscript } = require("../utils/logs/transcript");
const { isBypassUser } = require("../bypass");
const { fail, denied } = require("../utils/notice");

const MAX_MESSAGES = 500;
const BULK_LIMIT_MS = 14 * 24 * 60 * 60 * 1000 - 60_000; // o Discord só apaga em lote o que tem menos de 14 dias
const PARALLEL = 5; // mensagens antigas apagadas ao mesmo tempo
const REFRESH_EVERY_MS = 5000; // o painel só se atualiza a cada 5 segundos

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

module.exports = {
  name: "limpar",
  aliases: ["clear"],
  async execute(message, args) {
    // Apenas os cargos da equipe podem usar o comando
    if (!(isBypassUser(message.member) || message.member.roles.cache.hasAny(...ALL_STAFF_ROLE_IDS))) {
      return denied(message.channel, "Este comando é só para a equipe.");
    }

    const prefix = await getPrefix(message.guild.id);
    const total = Number(args[0]);

    if (!Number.isInteger(total) || total < 1) {
      return fail(message.channel, `Informe de 1 a ${MAX_MESSAGES} mensagens.\nExemplo: \`${prefix}limpar 12\``);
    }
    if (total > MAX_MESSAGES) {
      return fail(message.channel, `O máximo é ${MAX_MESSAGES} por vez.\nExemplo: \`${prefix}limpar ${MAX_MESSAGES}\``);
    }

    const channel = message.channel;
    const me = message.guild.members.me;
    const perms = channel.permissionsFor(me);
    if (
      !perms?.has(PermissionFlagsBits.ManageMessages) ||
      !perms?.has(PermissionFlagsBits.ReadMessageHistory)
    ) {
      return fail(message.channel, "Preciso das permissões **Gerenciar Mensagens** e **Ver histórico de mensagens** neste canal.");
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

    const keep = (msg) => {
      deleted++;
      deletedIds.push(msg.id);
      entries.push({
        author: msg.author?.username,
        authorId: msg.author?.id,
        createdAt: msg.createdTimestamp,
        content: msg.content,
        attachments: [...(msg.attachments?.values() ?? [])].map((a) => a.url),
      });
    };
    const deleteOne = (msg) => msg.delete().then(() => keep(msg)).catch(() => {});

    try {
      let before = panel.id; // só o que veio antes do painel
      while (deleted < total) {
        const fetched = await channel.messages.fetch({ limit: Math.min(100, total - deleted + 1), before });
        if (!fetched.size) break;
        before = fetched.last().id;

        const batch = fetched.filter((m) => m.id !== message.id).first(total - deleted);
        batch.forEach((m) => suppressMessage(m.id)); // não gera "Mensagem apagada" individual

        const limit = Date.now() - BULK_LIMIT_MS;
        const fresh = batch.filter((m) => m.createdTimestamp > limit);
        let single = batch.filter((m) => m.createdTimestamp <= limit);

        // Menos de 14 dias: tudo de uma vez
        if (fresh.length > 1) {
          const result = await channel.bulkDelete(fresh.map((m) => m.id), true).catch(() => null);
          if (result) fresh.forEach((m) => result.has(m.id) && keep(m));
          else single = [...fresh, ...single];
        } else {
          single = [...fresh, ...single];
        }

        // Mais antigas (o Discord não aceita em lote): algumas por vez
        for (let i = 0; i < single.length; i += PARALLEL) {
          await Promise.all(single.slice(i, i + PARALLEL).map(deleteOne));
          refresh();
        }
        refresh();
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
