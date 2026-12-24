// /menu › Figurinhas: enquanto o recebimento está aberto, figurinhas, imagens, GIFs e links
// que a pessoa enviar no canal são adicionados ao servidor.
const { collect } = require("../handlers/figurinhasMenuHandlers");

module.exports = {
  name: "messageCreate",
  async execute(message) {
    if (message.author.bot || !message.guild) return;
    await collect(message).catch((err) => console.error("[FIGURINHAS]", err?.message ?? err));
  },
};
