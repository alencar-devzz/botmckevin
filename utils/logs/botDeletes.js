const { MessageManager } = require("discord.js");

// Guarda os IDs de mensagens que o NOSSO bot apagou (message.delete(), channel.messages.delete(id)),
// de qualquer comando ou evento. O registro de auditoria nem sempre mostra isso, então o log
// de mensagem apagada usa essa marca para dizer que foi o bot.
const recent = new Map(); // messageId -> expira em (ms)
const TTL = 60_000;

const original = MessageManager.prototype.delete;
if (!original.__logsPatched) {
  const patched = function (message, ...rest) {
    const id = this.resolveId?.(message) ?? message;
    if (id) recent.set(String(id), Date.now() + TTL);
    return original.call(this, message, ...rest);
  };
  patched.__logsPatched = true;
  MessageManager.prototype.delete = patched;
}

// Retorna true (e consome a marca) se o nosso bot apagou essa mensagem
function consumeBotDelete(id) {
  const exp = recent.get(id);
  if (exp === undefined) return false;
  recent.delete(id);
  return exp >= Date.now();
}

module.exports = { consumeBotDelete };
