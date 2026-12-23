const { getNukeConfig, canUseNuke } = require("../utils/nuke/store");
const { nukeChannel, nukeBlocker, cooldownLeft } = require("../utils/nuke/engine");
const { fail, denied } = require("../utils/notice");

module.exports = {
  name: "nnuke",
  category: "Moderação",
  description: "Recria o canal do zero (mesmo nome, permissões e categoria) e apaga o antigo.",
  usage: "nnuke",
  staffOnly: true,

  async execute(message) {
    const { guild, channel, member } = message;
    if (!guild || !member) return;

    const cfg = await getNukeConfig(guild.id);
    if (!cfg.enabled) return fail(channel, "O comando **nnuke** está desativado. Ative no menu, em Moderação.");

    const verdict = canUseNuke(cfg, member, channel);
    if (!verdict.ok) {
      const texts = {
        protected: "Este canal é protegido e não pode ser recriado.",
        channel: "O comando **nnuke** não pode ser usado neste canal.",
        role: "Você não tem permissão para usar este comando.",
      };
      return denied(channel, texts[verdict.reason] ?? texts.role);
    }

    const blocker = nukeBlocker(channel);
    if (blocker) return fail(channel, blocker);

    const left = cooldownLeft(cfg, member, verdict.admin);
    if (left > 0) {
      return fail(channel, `<@${member.id}> aguarde **${Math.ceil(left / 1000)}s** para usar o \`nnuke\` de novo.`);
    }

    const result = await nukeChannel({ channel, member, cfg });
    if (!result.ok) await fail(channel, result.error);
  },
};
