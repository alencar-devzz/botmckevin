// Cargos acima do cargo mais alto do bot não geram log de cargos (criar, editar, excluir, dar ou remover de alguém).
function aboveBot(guild, role) {
  const me = guild?.members?.me;
  if (!me || !role) return false; // sem o bot em cache, não filtra
  return role.position > me.roles.highest.position;
}

// Cargo que o Discord cria sozinho quando um bot entra (cargo "gerenciado" do bot).
// Ele não gera log de cargos: a entrada do bot tem log próprio em Logs de bots.
function isBotRole(role) {
  return Boolean(role?.managed && role.tags?.botId);
}

// Cargo gerenciado de um bot específico (pode demorar um instante para aparecer no cache)
function botRole(guild, botId) {
  return guild.roles.cache.find((r) => r.managed && r.tags?.botId === botId) ?? null;
}

module.exports = { aboveBot, isBotRole, botRole };
