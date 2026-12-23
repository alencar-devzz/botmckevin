// Resposta efêmera em UMA chamada quando os dados já estão na memória.
// Só mostra "pensando" (deferReply) se montar a tela demorar, para não estourar os 3s do Discord.
const { MessageFlags } = require("discord.js");

const WAIT_MS = 1200;

// build: função async que devolve { components, ... }. Retorna a mensagem enviada.
async function fastReply(interaction, build) {
  const work = build();
  let timer;
  const slow = new Promise((resolve) => (timer = setTimeout(resolve, WAIT_MS, null)));
  const ready = await Promise.race([work, slow]).finally(() => clearTimeout(timer));

  const flags = MessageFlags.Ephemeral | MessageFlags.IsComponentsV2;
  if (ready) {
    const response = await interaction.reply({ allowedMentions: { parse: [] }, ...ready, flags, withResponse: true });
    return response.resource.message;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  return interaction.editReply({ allowedMentions: { parse: [] }, ...(await work), flags: MessageFlags.IsComponentsV2 });
}

module.exports = { fastReply };
