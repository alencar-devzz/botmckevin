const TicketRecord = require("../database/models/TicketRecord");

// Tickets abertos de um usuário em um painel. Remove os que não existem mais.
async function getOpenTickets(client, guildId, panelId, userId) {
  const records = await TicketRecord.find({ guildId, panelId, userId }).lean();
  const alive = [];

  for (const record of records) {
    const thread = await client.channels.fetch(record.threadId).catch(() => null);
    if (thread && !thread.archived) alive.push(record);
    else await TicketRecord.deleteOne({ _id: record._id });
  }
  return alive;
}

const createRecord = (data) => TicketRecord.create(data);
const findRecord = (threadId) => TicketRecord.findOne({ threadId }).lean();
const setClaimed = (threadId, userId) => TicketRecord.updateOne({ threadId }, { claimedBy: userId });
// Assume o ticket de forma atômica: só funciona se ninguém assumiu ainda. Retorna o registro ou null.
const claimTicket = (threadId, userId) =>
  TicketRecord.findOneAndUpdate({ threadId, claimedBy: null }, { claimedBy: userId }, { returnDocument: "after" }).lean();
// Painel staff: pessoas adicionadas e call do ticket
const addMembers = (threadId, ids) =>
  TicketRecord.updateOne({ threadId }, { $addToSet: { addedMembers: { $each: ids } } });
const removeMembers = (threadId, ids) =>
  TicketRecord.updateOne({ threadId }, { $pull: { addedMembers: { $in: ids } } });
const setCall = (threadId, channelId) => TicketRecord.updateOne({ threadId }, { callChannelId: channelId });
const deleteRecord = (threadId) => TicketRecord.deleteOne({ threadId });
const deleteRecordsByPanel = (panelId) => TicketRecord.deleteMany({ panelId });
const countOpen = (guildId, panelId = null) =>
  TicketRecord.countDocuments(panelId ? { guildId, panelId } : { guildId });

module.exports = {
  getOpenTickets,
  createRecord,
  findRecord,
  setClaimed,
  claimTicket,
  addMembers,
  removeMembers,
  setCall,
  deleteRecord,
  deleteRecordsByPanel,
  countOpen,
};
