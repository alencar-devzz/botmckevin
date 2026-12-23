const { SlashCommandBuilder, InteractionContextType } = require("discord.js");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { listSorteios } = require("../utils/sorteio/store");
const { listView } = require("../ui/sorteio");
const { isBypassUser } = require("../bypass");
const { replyDenied } = require("../utils/notice");
const { fastReply } = require("../utils/fastReply");

// /sorteio: central de sorteios. Painel efêmero em Components V2 (só quem usou o comando vê).
// Só quem tem um dos cargos de utils/staffRoles.js pode usar. Os botões ficam em handlers/sorteioHandlers.js.
module.exports = {
  name: "sorteio",
  category: "Comunidade",
  staffOnly: true,

  data: new SlashCommandBuilder()
    .setName("sorteio")
    .setDescription("Cria, publica e acompanha sorteios por um painel.")
    .setContexts(InteractionContextType.Guild),

  async executeSlash(interaction) {
    if (!(isBypassUser(interaction.member) || interaction.member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS))) {
      return replyDenied(interaction, "Este comando é só para a equipe.");
    }

    await fastReply(interaction, async () => ({ components: listView(interaction.guild, await listSorteios(interaction.guild.id)) }));
  },
};
