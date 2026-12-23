const { SlashCommandBuilder, InteractionContextType } = require("discord.js");
const { replyDenied } = require("../utils/notice");
const { fastReply } = require("../utils/fastReply");
const { buildMainMenu } = require("../ui/mainMenu");
const { startMenuSession } = require("../utils/menuSession");
const { getPrefix } = require("../utils/getPrefix");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { isBypassUser } = require("../bypass");
const { warmSystemStates } = require("../utils/categoryStatus");
const { warmAccess } = require("../utils/access");

// /menu: painel de configurações do bot. Resposta efêmera (só quem usou vê).
// Só quem tem um dos cargos de utils/staffRoles.js pode abrir o menu.
module.exports = {
  name: "menu",
  category: "Configuração",
  staffOnly: true,

  data: new SlashCommandBuilder()
    .setName("menu")
    .setDescription("Abre o menu de configurações do bot.")
    .setContexts(InteractionContextType.Guild),

  async executeSlash(interaction) {
    if (!(isBypassUser(interaction.member) || interaction.member?.roles?.cache?.hasAny(...ALL_STAFF_ROLE_IDS))) {
      return replyDenied(interaction, "Este comando é só para a equipe.");
    }

    // Aquece os caches enquanto o painel abre: os primeiros cliques (categorias, engrenagens) já saem da memória
    warmSystemStates(interaction.guildId);
    warmAccess(interaction.guildId);

    const sent = await fastReply(interaction, async () => ({
      components: buildMainMenu({ guild: interaction.guild, client: interaction.client, prefix: await getPrefix(interaction.guild.id) }),
    }));

    // Expira após 5 minutos sem interação
    startMenuSession(interaction, sent);
  },
};
