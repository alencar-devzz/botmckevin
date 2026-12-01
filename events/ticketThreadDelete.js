const { deleteRecord } = require("../utils/ticketRecords");
const { cleanupTicketCall } = require("../utils/ticketCall");

// Quando um tópico de ticket é apagado (por qualquer motivo), apaga a call dele (se houver) e remove o registro
module.exports = {
  name: "threadDelete",
  async execute(thread) {
    await cleanupTicketCall(thread.client, thread.id);
    await deleteRecord(thread.id).catch(() => {});
  },
};
