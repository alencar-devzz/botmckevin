const { findImporting } = require("../utils/figurinhas/store");
const { enqueueStickers } = require("../utils/figurinhas/importer");

// Enquanto a importação do painel n!fig está ativa, as figurinhas que a pessoa enviar no canal
// são copiadas para o servidor (nome, emoji e descrição escolhidos no painel).
module.exports = {
  name: "messageCreate",
  async execute(message) {
    if (message.author.bot || !message.guild) return;
    if (!message.stickers?.size) return;

    const session = findImporting(message.guild.id, message.channelId, message.author.id);
    if (!session) return;

    enqueueStickers(session, [...message.stickers.values()]);
  },
};
