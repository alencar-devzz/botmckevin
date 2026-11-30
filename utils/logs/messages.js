const { AuditLogEvent, AttachmentBuilder } = require("discord.js");
const { activeCategory, deliver } = require("./send");
const { findAudit } = require("./audit");
const { isSuppressed } = require("./suppress");
const { code, userChip, executorChip, channelChip, inlineText, field, group } = require("./format");
const { renderMessageCard, formatCardTime } = require("./card");
const { buildTranscript } = require("./transcript");
const {
  getStored,
  getManyStored,
  swapContent,
  removeStored,
  authorFromStored,
} = require("./messageStore");

const CARD_NAME = "mensagem.png";

const jumpUrl = (guildId, channelId, messageId) => `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
const avatarOf = (user) => user?.displayAvatarURL?.({ extension: "png", size: 128 });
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

        const entry = author
          ? await findAudit(guild, AuditLogEvent.MessageDelete, author.id, {
              match: (e) => e.extra?.channel?.id === message.channelId,
              tries: 1,
              delay: 800,
            })
          : null;

        const text = message.content || stored?.content;
        const content = text
          ? text
          : message.partial && !stored
            ? "(indisponível: a mensagem não foi salva)"
            : "(sem texto)";
        const attachments = message.attachments?.size || stored?.attachments?.length || 0;

        // Só mostra "Por" quando quem apagou não foi o próprio autor (moderador ou o bot)
        const byOther = entry?.executor && entry.executor.id !== author?.id;

        // Imagem com a mensagem apagada (se não conseguir montar, o conteúdo vai em texto)
        const png = await renderMessageCard({
          guild,
          channelName: message.channel?.name ?? "canal",
          label: "Mensagem apagada",
          by: byOther ? nameOf(entry.executor) : null,
          boxes: [
            {
              name: nameOf(author),
              altName: author?.username,
              avatarUrl: avatarOf(author),
              timeLabel: "ENVIADA",
              time: formatCardTime(message.createdTimestamp ?? Date.now()),
              content,
              note: attachments ? `${attachments} anexo(s)` : null,
            },
          ],
          ids: [
            ["ID do usuário", author?.id ?? "—"],
            ["ID do servidor", guild.id],
            ["ID do canal", message.channelId],
            ["ID da mensagem", message.id],
          ],
        });

        await deliver(guild, cfg, {
          cardOnly: !!png, // com a imagem pronta, vai só ela (sem o box de embed)
          link: { label: "Ir para o canal", url: jumpUrl(guild.id, message.channelId, message.id) },
          title: "Mensagem apagada",
          thumbnail: avatarOf(author),
          items: [
            group("Autor", [author ? userChip(author) : code("Desconhecido")]),
            group("Detalhes", [
              field("Canal", channelText(message)),
              field("Mensagem", `[Clique aqui](${jumpUrl(guild.id, message.channelId, message.id)})`),
              !png && field("Conteúdo", code(inlineText(content))),
              !png && attachments ? field("Anexos", code(attachments)) : null,
            ]),
            byOther && field("Por", executorChip(entry)),
          ],
          gallery: png ? [CARD_NAME] : undefined,
          files: png ? [new AttachmentBuilder(png, { name: CARD_NAME })] : undefined,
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
      const sentTime = formatCardTime(newMessage.createdTimestamp ?? Date.now());
      const editedTime = formatCardTime(newMessage.editedTimestamp ?? Date.now());
      const png = await renderMessageCard({
        guild,
        channelName: newMessage.channel?.name ?? "canal",
        label: "Mensagem editada",
        boxes: [
          {
            heading: "Antes",
            name: nameOf(author),
            altName: author.username,
            avatarUrl: avatarOf(author),
            timeLabel: "ENVIADA",
            time: sentTime,
            content: before ?? "(indisponível: a mensagem não foi salva)",
            maxLines: 8,
          },
          {
            heading: "Depois",
            name: nameOf(author),
            altName: author.username,
            avatarUrl: avatarOf(author),
            timeLabel: "EDITADA",
            time: editedTime,
            content: newMessage.content || "(sem texto)",
            maxLines: 8,
          },
        ],
        ids: [
          ["ID do usuário", author.id],
          ["ID do servidor", guild.id],
          ["ID do canal", newMessage.channelId],
          ["ID da mensagem", newMessage.id],
        ],
      });

      await deliver(guild, cfg, {
        cardOnly: !!png,
        link: { label: "Ir para a mensagem", url: newMessage.url },
        title: "Mensagem editada",
        thumbnail: avatarOf(author),
        items: [
          group("Autor", [userChip(author)]),
          group("Detalhes", [
            field("Canal", channelText(newMessage)),
            field("Mensagem", `[Clique aqui](${newMessage.url})`),
            !png && field("Antes", code(inlineText(before ?? "indisponível"))),
            !png && field("Depois", code(inlineText(newMessage.content))),
          ]),
        ],
        gallery: png ? [CARD_NAME] : undefined,
        files: png ? [new AttachmentBuilder(png, { name: CARD_NAME })] : undefined,
      });
    },
  },
];
