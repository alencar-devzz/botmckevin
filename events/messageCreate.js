const { getPrefix, DEFAULT_PREFIX } = require("../utils/getPrefix");
const { runAs } = require("../utils/logs/actor");
const { claimEvent } = require("../utils/claimEvent");
const { suppressMessage, clearSuppressed } = require("../utils/logs/suppress");
const { track } = require("../utils/metrics");
const { fail } = require("../utils/notice");
const { getAfk, removeAfk } = require("../utils/afk/store");

async function welcomeBack(message) {
  await removeAfk(message.guild.id, message.author.id);
  // Durante um deploy duas instâncias estão online: só uma envia o aviso
  if (!(await claimEvent(`afk-back:${message.id}`))) return;
  const sent = await message.channel.send({ content: `Bem-vindo de volta <@${message.author.id}>, seu AFK foi removido!` });
  setTimeout(() => sent.delete().catch(() => {}), 5000);
}

// AFK: tira a pessoa do AFK quando ela escreve e avisa quando marcam alguém ausente em mensagem comum
async function handleAfk(message, prefix) {
  const guildId = message.guild.id;
  const isAfkCommand =
    message.content.startsWith(prefix) &&
    message.content.slice(prefix.length).trim().split(/\s+/)[0]?.toLowerCase() === "afk";

  if (!isAfkCommand && (await getAfk(guildId, message.author.id))) {
    welcomeBack(message).catch((err) => console.error("[AFK] Erro ao remover o AFK:", err)); // não segura o comando
  }

  // Aviso de AFK só em mensagens comuns: comandos por prefixo (ex.: n!ban @fulano) não mostram o aviso
  if (message.content.startsWith(prefix)) return;

  const lines = [];
  for (const user of message.mentions.users.values()) {
    if (user.bot || user.id === message.author.id) continue;
    const entry = await getAfk(guildId, user.id);
    if (entry) lines.push(`<@${user.id}> está ausente no momento: ${entry.reason ?? "AFK"}`);
  }
  if (lines.length && (await claimEvent(`afk-warn:${message.id}`))) {
    message.channel
      .send({ content: lines.join("\n"), allowedMentions: { parse: [] } })
      .catch(() => {});
  }
}

module.exports = {
  name: "messageCreate",
  async execute(message) {
    if (message.author.bot || !message.guild) return;

    // Se o banco falhar, usa o prefixo padrão em vez de ignorar a mensagem (ou derrubar o bot)
    let prefix = DEFAULT_PREFIX;
    try {
      prefix = await getPrefix(message.guild.id);
    } catch (err) {
      console.error("[PREFIXO] Erro ao buscar o prefixo, usando o padrão:", err?.message ?? err);
    }

    try {
      await handleAfk(message, prefix);
    } catch (err) {
      console.error("[AFK] Erro ao processar AFK:", err);
    }

    // "cl" sem prefixo: apaga as mensagens de quem digitou (configurável no n!menu).
    // Também aceita: responder uma mensagem com "cl", "cl @pessoa" ou "cl ID" para apagar as mensagens daquela pessoa.
    if (/^cl(\s+(<@!?\d{17,20}>|\d{17,20}))?$/i.test(message.content.trim())) {
      const cl = message.client.commands.get("cl");
      if (!cl) return;
      if (!(await claimEvent(`cmd:${message.id}`))) return; // outra instância já cuidou desta mensagem
      track("prefixo");
      try {
        return await runAs(message.author, () => cl.execute(message, []));
      } catch (err) {
        track("erros");
        console.error('[COMANDO] Erro ao executar "cl":', err);
        return;
      }
    }

    // Comandos normais por prefixo
    if (!message.content.startsWith(prefix)) return;

    const args = message.content.slice(prefix.length).trim().split(/\s+/);
    const commandName = args.shift().toLowerCase();

    const command = message.client.commands.get(commandName);
    if (!command || typeof command.execute !== "function") return; // comandos só-slash (ex.: /help)

    // Durante um deploy duas instâncias estão online: só uma executa o comando
    if (!(await claimEvent(`cmd:${message.id}`))) return;

    // Apaga a mensagem do comando assim que ele é reconhecido.
    // Marca como "suprimida" para o sistema de logs não registrar como mensagem apagada.
    track("prefixo");
    suppressMessage(message.id);
    clearSuppressed([message.id]);
    message.delete().catch(() => {});

    try {
      await runAs(message.author, () => command.execute(message, args));
    } catch (err) {
      track("erros");
      console.error(`[COMANDO] Erro ao executar "${commandName}":`, err);
      fail(message.channel, "O comando falhou. Tente de novo em alguns segundos.");
    }
  },
};
