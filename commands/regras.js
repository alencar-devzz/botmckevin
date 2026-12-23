const { MessageFlags } = require("discord.js");
const { buildRegrasPanel } = require("../ui/regras");
const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { isBypassUser } = require("../bypass");
const { denied } = require("../utils/notice");

module.exports = {
  name: "regras",
  async execute(message) {
    // Apenas os cargos da equipe podem usar o comando
    if (!(isBypassUser(message.member) || message.member.roles.cache.hasAny(...ALL_STAFF_ROLE_IDS))) {
      return denied(message.channel, "Este comando é só para a equipe.");
    }

    message.delete().catch(() => {});

    await message.channel.send({
      components: buildRegrasPanel(),
      flags: MessageFlags.IsComponentsV2,
    });
  },
};
