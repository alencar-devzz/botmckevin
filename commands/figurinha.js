const { MessageFlags } = require("discord.js");
const ui = require("../ui/figurinhas");
const { fail, denied } = require("../utils/notice");
const store = require("../utils/figurinhas/store");
const { canManage, botCanManage, loadStickers } = require("../utils/figurinhas/stickers");
const { suppressMessage } = require("../utils/logs/suppress");

// n!fig (também n!figurinha, n!figurinhas, n!sticker...): painel de figurinhas do servidor.
// Lista, adiciona, importa de outros servidores, renomeia em massa e remove. A mensagem do comando
// já é apagada pelo events/messageCreate.js.
module.exports = {
  name: "figurinha",
  aliases: ["fig", "figs", "figurinhas", "sticker", "stickers"],
  category: "Utilidades",
  description: "Abre o painel de figurinhas: lista, adiciona, importa, renomeia em massa e remove.",
  usage: "fig",
  staffOnly: true,

  async execute(message) {
    if (!canManage(message.member)) {
      return denied(message.channel, "Você precisa da permissão **Gerenciar expressões**.");
    }
    if (!botCanManage(message.guild)) {
      return fail(message.channel, "Me dê a permissão **Gerenciar expressões** e use o comando de novo.");
    }

    let stickers;
    try {
      stickers = await loadStickers(message.guild);
    } catch (err) {
      console.error("[FIGURINHAS] Não consegui buscar as figurinhas:", err?.message ?? err);
      return fail(message.channel, "Não consegui buscar as figurinhas. Use o comando de novo em alguns segundos.");
    }

    const session = store.createSession({
      guild: message.guild,
      userId: message.author.id,
      userTag: message.author.tag ?? message.author.username,
      channelId: message.channelId,
      stickers,
    });

    const panel = await message.channel.send({
      ...ui.renderPayload(session),
      flags: MessageFlags.IsComponentsV2,
    });
    suppressMessage(panel.id); // o painel temporário não vira log de mensagem apagada
    store.register(session, panel);
  },
};
