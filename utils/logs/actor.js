// Quem PEDIU uma ação que o bot executou (n!ban, /kick, botões dos painéis...).
// No registro de auditoria do Discord o autor é sempre o bot, então os logs perguntam aqui quem foi.
// Funciona sozinho: os comandos e interações rodam dentro de runAs(pessoa, ...) e toda alteração
// que o bot manda para a API dentro desse contexto fica marcada no nome dela.
// Ações automáticas (anti-raid, portaria...) rodam fora do contexto e continuam no nome do bot.
const { AsyncLocalStorage } = require("node:async_hooks");
const { REST } = require("discord.js");

const context = new AsyncLocalStorage();
const marks = new Map(); // id do alvo -> { user, expires }
const TTL = 30_000;

const runAs = (user, fn) => context.run(user, fn);

// Qual é o alvo da alteração (o mesmo id que aparece no registro de auditoria)
function targetOf(route) {
  const guild = route.match(/^\/guilds\/\d+\/(?:bans|members|roles|channels)\/(\d+)/);
  if (guild) return guild[1];
  const message = route.match(/^\/channels\/\d+\/messages\/(\d+)$/);
  if (message) return message[1];
  return route.match(/^\/channels\/(\d+)(?:$|\/permissions\/|\/messages\/bulk-delete$)/)?.[1] ?? null;
}

function mark(id, user) {
  if (!id) return;
  // sem pessoa = ação automática: apaga a marca antiga para não culpar quem não fez
  if (!user) return void marks.delete(id);
  if (marks.size > 2000) marks.clear();
  marks.set(id, { user, expires: Date.now() + TTL });
}

function actorOf(targetId) {
  const found = marks.get(targetId);
  // a própria pessoa como alvo (verificação, cargo por botão) continua como ação do bot
  if (!found || found.expires < Date.now() || found.user.id === targetId) return null;
  return found.user;
}

const original = REST.prototype.request;
REST.prototype.request = async function (options) {
  const method = String(options?.method ?? "").toUpperCase();
  if (method === "GET") return original.call(this, options);

  const user = context.getStore();
  const route = String(options?.fullRoute ?? "");
  mark(targetOf(route), user);
  const result = await original.call(this, options);
  // canal ou cargo criado: o id só existe na resposta
  if (method === "POST" && /^\/guilds\/\d+\/(channels|roles)$/.test(route)) mark(result?.id, user);
  return result;
};

module.exports = { runAs, actorOf };
