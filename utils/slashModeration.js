const { MessageFlags } = require("discord.js");
const { buildConfirmPanel } = require("../ui/moderation");
const { replyFail, replyDenied } = require("./notice");
const { setPendingModeration } = require("./pendingModeration");
const { isBypassUser } = require("../bypass");

// Todas as respostas dos slash commands de moderação são efêmeras
// (só quem usou o comando consegue ver) e em Components V2.
const EPHEMERAL_V2 = MessageFlags.Ephemeral | MessageFlags.IsComponentsV2;

// Erro efêmero no padrão do bot
const replyEphemeral = (interaction, text) => replyFail(interaction, text);

// Confere a permissão de quem usou o comando.
// Retorna true se pode continuar; se não puder, já responde (efêmero) e retorna false.
async function requirePermission(interaction, permission, text) {
  if (isBypassUser(interaction.user) || interaction.memberPermissions?.has(permission)) return true;
  await replyDenied(interaction, text);
  return false;
}

// Valida o alvo da ação. Retorna o texto do erro, ou null se estiver tudo certo.
// botCheck: "bannable" | "kickable" | "moderatable" (o que o bot consegue fazer com o membro)
function validateTarget(interaction, { user, member, requireMember = false, botCheck = null }) {
  const { guild, client } = interaction;

  if (user.id === interaction.user.id) {
    return "Você não pode usar este comando em si mesmo.";
  }
  if (user.id === client.user.id) {
    return "Não posso usar este comando em mim mesmo.";
  }
  if (user.id === guild.ownerId) {
    return "Não é possível usar este comando no dono do servidor.";
  }
  if (requireMember && !member) {
    return "Esse usuário não está neste servidor.";
  }

  if (member) {
    const autorEhDono = interaction.user.id === guild.ownerId;
    if (
      !autorEhDono &&
      interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0
    ) {
      return "Você não pode moderar alguém com cargo igual ou superior ao seu.";
    }

    if (botCheck && member[botCheck] === false) {
      return "Não consigo executar essa ação nesse usuário. Verifique a hierarquia dos meus cargos e as minhas permissões.";
    }
  }

  return null;
}

// Mostra o painel de confirmação (efêmero, sem expiração) e deixa a ação pendente.
// Os botões Confirmar/Cancelar continuam sendo tratados por handlers/moderationHandlers.js.
async function sendConfirm(interaction, { action, title, question, user, member, reason, duration }) {
  // Foto do usuário no canto do painel; sem aviso de expiração.
  const avatarUrl = user.displayAvatarURL({ extension: "png", size: 256 });

  // withResponse: a mensagem já volta na mesma chamada (sem fetchReply depois)
  const response = await interaction.reply({
    withResponse: true,
    components: buildConfirmPanel({
      title,
      question,
      reason,
      userId: user.id,
      executorId: interaction.user.id,
      avatarUrl,
      expires: false,
    }),
    flags: EPHEMERAL_V2,
    allowedMentions: { parse: [] },
  });

  const panelMsg = response.resource.message;

  setPendingModeration(
    panelMsg.id,
    {
      action,
      targetId: user.id,
      targetTag: user.tag ?? user.username,
      reason,
      guild: interaction.guild,
      member,
      duration,
      avatarUrl,
      // Mensagem efêmera não pode ser apagada pelo canal: ao expirar,
      // o painel é removido pela própria resposta da interação.
      message: { delete: () => interaction.deleteReply() },
      authorId: interaction.user.id,
    },
    null // sem expiração
  );
}

module.exports = { EPHEMERAL_V2, replyEphemeral, requirePermission, validateTarget, sendConfirm };
