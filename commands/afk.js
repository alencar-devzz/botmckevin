const { setAfk } = require("../utils/afk/store");

const MAX_REASON = 200;

module.exports = {
  name: "afk",
  async execute(message, args) {
    const raw = args.join(" ").trim();

    if (raw.length > MAX_REASON) {
      await message.channel
        .send({
          content: `<@${message.author.id}> o motivo do AFK pode ter no máximo ${MAX_REASON} caracteres.`,
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
      return;
    }

    const reason = raw || null;
    await setAfk(message.guild.id, message.author.id, reason);
    const since = Math.floor(Date.now() / 1000); // o Discord atualiza o "há X" sozinho

    const sent = await message.channel.send({
      content: [
        `- **Seu AFK foi ativado!** **Motivo** · ${reason ?? "Não informado"}`,
        `  - <:note:1584411484170092694> desde <t:${since}:R>`,
      ].join("\n"),
      allowedMentions: { parse: [] },
    });
    setTimeout(() => sent.delete().catch(() => {}), 5000);
  },
};
