const { MessageFlags } = require("discord.js");
const { buildBoosterPanel } = require("../ui/booster");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { isBypassUser } = require("../bypass");
const { denied } = require("../utils/notice");

module.exports = {
  name: "booster",
  async execute(message) {
    // Apenas os cargos da equipe podem usar o comando
    if (!(isBypassUser(message.member) || message.member.roles.cache.hasAny(...ALL_STAFF_ROLE_IDS))) {
      return denied(message.channel, "Este comando é só para a equipe.");
    }

    message.delete().catch(() => {});

    await message.channel.send({
      components: buildBoosterPanel(),
      flags: MessageFlags.IsComponentsV2,
    });
  },
};
