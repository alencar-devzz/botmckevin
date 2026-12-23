const { fail } = require("../utils/notice");
const { getPrefix } = require("../utils/getPrefix");
const { setAfk } = require("../utils/afk/store");

const MAX_REASON = 200;

module.exports = {
  name: "afk",
  async execute(message, args) {
    const raw = args.join(" ").trim();

    if (raw.length > MAX_REASON) {
      return fail(message.channel, `O motivo pode ter até ${MAX_REASON} caracteres.\nExemplo: \`${await getPrefix(message.guild.id)}afk almoçando\``);
    }

    const reason = raw || null;
    await setAfk(message.guild.id, message.author.id, reason);
    const since = Math.floor(Date.now() / 1000); // o Discord atualiza o "há X" sozinho

    await message.channel.send({
      content: [
        `- **Seu AFK foi ativado!** **Motivo** · ${reason ?? "Não informado"}`,
        `  - <:note:1585119960219385928> desde <t:${since}:R>`,
      ].join("\n"),
      allowedMentions: { parse: [] },
    });
  },
};
