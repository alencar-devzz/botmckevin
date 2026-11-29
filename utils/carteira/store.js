const Wallet = require("../../database/models/Wallet");

// Serviço da carteira. Use estas funções em qualquer sistema que dê ou tire moedas:
//   const { addCoins } = require("../carteira/store");
//   await addCoins(guildId, userId, 100);

/** Saldo atual da pessoa (0 se ela ainda não tem carteira). */
async function getBalance(guildId, userId) {
  const doc = await Wallet.findOne({ guildId, userId }).lean();
  return Number(doc?.balance ?? 0);
}

/** Soma moedas à carteira (cria se não existir). Devolve o novo saldo. */
async function addCoins(guildId, userId, amount) {
  const value = Math.floor(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return getBalance(guildId, userId);

  const doc = await Wallet.findOneAndUpdate(
    { guildId, userId },
    { $inc: { balance: value, totalEarned: value } },
    { new: true, upsert: true }
  ).lean();
  return Number(doc.balance ?? 0);
}

/**
 * Tira moedas da carteira, só se houver saldo suficiente (operação única no banco).
 * Devolve true se tirou, false se o saldo não bastava.
 */
async function removeCoins(guildId, userId, amount) {
  const value = Math.floor(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return false;

  const doc = await Wallet.findOneAndUpdate(
    { guildId, userId, balance: { $gte: value } },
    { $inc: { balance: -value } },
    { new: true }
  ).lean();
  return Boolean(doc);
}

module.exports = { getBalance, addCoins, removeCoins };
