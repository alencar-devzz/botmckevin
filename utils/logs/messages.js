const { AuditLogEvent } = require("discord.js");
const { activeCategory, deliver } = require("./send");
const { findAudit } = require("./audit");
const { isSuppressed } = require("./suppress");
const { actorOf } = require("./actor");
const { code, userChip, executorChip, channelChip, inlineText, field, group, block, codeBlock } = require("./format");
const { consumeBotDelete } = require("./botDeletes");
const { buildTranscript } = require("./transcript");
const {
  getStored,
  getManyStored,
  swapContent,
  removeStored,
  authorFromStored,
} = require("./messageStore");

const avatarOf = (user) => user?.displayAvatarURL?.({ extension: "png", size: 128 });
// Avatar ATUAL do autor: o cache (e o que foi salvo no Mongo) pode ter o avatar da época da mensagem.
// Com avatar próprio do servidor, vale ele. Se a consulta falhar (saiu da conta, webhook), usa o que tiver.
async function currentAvatar(guild, author) {
  if (!author) return undefined;
  const who =
    (await guild.members.fetch({ user: author.id, force: true }).catch(() => null)) ??
    (await guild.client.users.fetch(author.id, { force: true }).catch(() => null));
  return avatarOf(who) ?? avatarOf(author);
}
const nameOf = (user) => user?.globalName ?? user?.username ?? "Desconhecido";
const channelText = (message) =>
  message.channel ? channelChip(message.channel) : `<#${message.channelId}>`;

module.exports = [
  // Mensagem apagada
  {
    name: "messageDelete",
    async execute(message) {
      const guild = message.guild;
      if (!guild) return;

      // Depois de um reinício o Discord não entrega autor nem texto: busca o que foi salvo no Mongo
      const stored = await getStored(message.id);
      try {
        if (isSuppressed(message.id)) return; // apagada pelo comando limpar: vai num log único
        const author = message.author ?? authorFromStored(stored);
        const cfg = await activeCategory(guild, "mensagens", author?.bot);
        if (!cfg) return;

        // Se o nosso bot apagou, já sabemos quem foi; senão procura no registro de auditoria (outros bots e moderadores)
        const byOurBot = consumeBotDelete(message.id);
        const entry = author && !byOurBot
          ? await findAudit(guild, AuditLogEvent.MessageDelete, author.id, {
              match: (e) => e.extra?.channel?.id === message.channelId,
              tries: 2,
              delay: 1000,
            })
          : null;

        const text = message.content || stored?.content;
        const content = text
          ? text
          : message.partial && !stored
            ? "(indisponível: a mensagem não foi salva)"
            : "(sem texto)";
        const attachments = message.attachments?.size || stored?.attachments?.length || 0;

        // Só mostra "Por" quando quem apagou não foi o próprio autor (moderador, nosso bot ou outro bot)
        const deleter = byOurBot ? { executor: actorOf(message.id) ?? message.client.user } : entry;
        const byOther = deleter?.executor && deleter.executor.id !== author?.id;

        await deliver(guild, cfg, {
          title: "Mensagem apagada",
          thumbnail: await currentAvatar(guild, author),
          items: [
            group("Autor", [author ? userChip(author) : code("Desconhecido")]),
            group("Detalhes", [field("Canal", channelText(message))]),
            attachments ? field("Anexos", code(attachments)) : null,
            byOther && field("Por", executorChip(deleter)),
            block("Conteúdo", codeBlock(content)),
          ],
        });
      } finally {
        removeStored(message.id); // a mensagem não existe mais: libera o espaço no Mongo
      }
    },
  },

  // Apagamento em massa (bulkDelete, ferramentas de moderação etc.): um log só
  {
    name: "messageDeleteBulk",
    async execute(messages, channel) {
      const guild = channel?.guild;
      if (!guild) return;
      const stored = await getManyStored([...messages.keys()]);
      removeStored([...messages.keys()]);
      const list = [...messages.values()].filter((m) => !isSuppressed(m.id));
      if (!list.length) return;

      const cfg = await activeCategory(guild, "mensagens");
      if (!cfg) return;

      const entry = await findAudit(guild, AuditLogEvent.MessageBulkDelete, null, {
        match: (e) => e.target?.id === channel.id || e.extra?.channel?.id === channel.id,
        tries: 1,
        delay: 800,
      });

      // .txt com o que deu para recuperar de cada mensagem
      let missing = 0;
      const entries = list.map((m) => {
        const saved = stored.get(m.id);
        const content = m.content || saved?.content || "";
        if (!m.content && !saved) missing++;
        return {
          author: m.author?.username ?? saved?.authorUsername,
          authorId: m.author?.id ?? saved?.authorId,
          createdAt: m.createdTimestamp,
          content,
          attachments: saved?.attachments?.map((a) => a.url) ?? [...(m.attachments?.values() ?? [])].map((a) => a.url),
        };
      });

      await deliver(guild, cfg, {
        title: "Mensagens apagadas em massa",
        items: [
          field("Canal", channelChip(channel)),
          field("Quantidade", `${code(list.length)} *(− ${missing} sem registro)*`),
          field("Por", executorChip(entry)),
        ],
        fileName: "mensagens.txt",
        files: [buildTranscript(entries)],
      });
    },
  },

  // Mensagem editada
  {
    name: "messageUpdate",
    async execute(oldMessage, newMessage) {
      if (newMessage.partial) await newMessage.fetch().catch(() => {});
      const guild = newMessage.guild;
      if (!guild || !newMessage.author) return;

      // Atualiza o Mongo com o texto novo e pega como estava antes (serve quando o bot reiniciou e o cache sumiu)
      const previous = await swapContent(newMessage);
      const before = oldMessage.content ?? previous?.content ?? null;
      if (before === newMessage.content) return; // só embed/fixação mudou

      const cfg = await activeCategory(guild, "mensagens", newMessage.author.bot);
      if (!cfg) return;

      const author = newMessage.author;

      await deliver(guild, cfg, {
        title: "Mensagem editada",
        thumbnail: await currentAvatar(guild, author),
        items: [
          group("Autor", [userChip(author)]),
          group("Detalhes", [field("Canal", channelText(newMessage))]),
        ],
        button: { text: "- **Mensagem:**", label: "Clique aqui", url: newMessage.url },
        after: [
          block("Antes", codeBlock(before ?? "(indisponível: a mensagem não foi salva)")),
          block("Depois", codeBlock(newMessage.content || "(sem texto)")),
        ],
      });
    },
  },
];
