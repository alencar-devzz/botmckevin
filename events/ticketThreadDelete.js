const { findRecord, deleteRecord } = require("../utils/ticketRecords");
const { cleanupTicketCall } = require("../utils/ticketCall");
const { removeStoredByChannel } = require("../utils/logs/messageStore");

// Quando um tópico de ticket é apagado (por qualquer motivo), apaga a call dele (se houver) e remove o registro
// e as mensagens salvas no banco
module.exports = {
  name: "threadDelete",
  async execute(thread) {
    const record = await findRecord(thread.id).catch(() => null);
    await cleanupTicketCall(thread.client, thread.id);
    if (record) await removeStoredByChannel(thread.id); // tópico de ticket apagado na mão
    await deleteRecord(thread.id).catch(() => {});
  },
};
