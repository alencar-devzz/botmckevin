// /menu › Emojis: enquanto o recebimento está aberto, emojis, figurinhas, imagens, GIFs e links
// que a pessoa enviar no canal são adicionados como emojis do servidor.
const { collect } = require("../handlers/emojisMenuHandlers");

module.exports = {
  name: "messageCreate",
  async execute(message) {
    if (message.author.bot || !message.guild) return;
    await collect(message).catch((err) => console.error("[EMOJIS]", err?.message ?? err));
  },
};
