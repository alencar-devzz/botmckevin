const { getPanel } = require("./ticketPanelStore");
const { findRecord } = require("./ticketRecords");

// Apaga a call do ticket (criada pelo Painel staff) quando o ticket é finalizado ou o tópico é excluído.
// Respeita a opção "Apagar a call ao finalizar o ticket" do painel. Chame ANTES de apagar o registro.
async function cleanupTicketCall(client, threadId) {
  try {
    const record = await findRecord(threadId);
    if (!record?.callChannelId) return;

    const panel = await getPanel(record.panelId);
    if (panel && panel.staff.callDeleteOnClose === false) return;

    const channel = await client.channels.fetch(record.callChannelId).catch(() => null);
    if (channel) await channel.delete("Ticket finalizado").catch((err) => {
      console.error("[TICKET] Não consegui apagar a call do ticket:", err?.message ?? err);
    });
  } catch (err) {
    console.error("[TICKET] Erro ao limpar a call do ticket:", err?.message ?? err);
  }
}

module.exports = { cleanupTicketCall };
