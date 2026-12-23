// Padrão único de avisos dos comandos: container curto, sem emojis.
// Prefixo: o aviso some sozinho depois de 5s. Slash: só quem usou o comando vê.
const { ContainerBuilder, TextDisplayBuilder, MessageFlags } = require("discord.js");
const { suppressMessage } = require("./logs/suppress");

const TITLES = { error: "Não deu certo", denied: "Sem permissão", ok: "Pronto" };
const DELETE_MS = 5000;

const build = (kind, text) => [
  new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${TITLES[kind]}**\n${text}`)),
];

async function send(channel, kind, text) {
  const sent = await channel
    .send({ components: build(kind, text), flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } })
    .catch(() => null);
  if (!sent) return;
  suppressMessage(sent.id); // aviso temporário não vira log de mensagem apagada
  setTimeout(() => sent.delete().catch(() => {}), DELETE_MS);
}

const reply = (interaction, kind, text) =>
  interaction.reply({
    components: build(kind, text),
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

module.exports = {
  build,
  fail: (channel, text) => send(channel, "error", text),
  denied: (channel, text) => send(channel, "denied", text),
  replyFail: (interaction, text) => reply(interaction, "error", text),
  replyDenied: (interaction, text) => reply(interaction, "denied", text),
};
