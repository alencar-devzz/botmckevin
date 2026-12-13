const { MessageFlags } = require("discord.js");
const { buildTicketPanelMessage } = require("../ui/ticket");
const { getPanel, updatePanel } = require("./ticketPanelStore");
const { loadTicketMedia } = require("./ticketMedia");

const MAX_TRACKED = 20;

// Envia o painel num canal e passa a acompanhá-lo (atualiza quando a configuração muda)
async function sendTicketPanel(channel, panel) {
  const media = await loadTicketMedia(panel, { withData: true });

  const { components, embeds, flags } = buildTicketPanelMessage(panel, media);
  const message = await channel.send({ components, embeds, files: media.panel.files, flags });

  const sent = panel.sent.filter((p) => p.messageId !== message.id);
  sent.push({ channelId: channel.id, messageId: message.id });
  await updatePanel(panel.id, { sent: sent.slice(-MAX_TRACKED) });

  return message;
}

// Edita a mensagem de um painel publicado; devolve a referência que continua valendo.
// Uma mensagem em Componentes V2 não pode virar Embed: nesse caso o painel é reenviado e o antigo apagado.
async function updateSentPanel(channel, message, panel, media) {
  const { components, embeds, flags } = buildTicketPanelMessage(panel, media);
  const wasV2 = message.flags.has(MessageFlags.IsComponentsV2);

  if (wasV2 && !flags) {
    const fresh = await channel.send({ components, embeds, files: media.panel.files });
    await message.delete().catch((err) => console.error("[TICKET] Não consegui apagar o painel antigo:", err.message));
    return { channelId: channel.id, messageId: fresh.id };
  }

  const payload = {
    components,
    files: media.panel.files,
    attachments: [], // troca os anexos antigos pelos atuais
  };
  if (flags) {
    payload.flags = flags;
    // Embed virando Container/Texto puro: é preciso limpar o conteúdo antigo
    if (!wasV2) Object.assign(payload, { content: null, embeds: [] });
  } else {
    payload.embeds = embeds;
  }
  await message.edit(payload);
  return { channelId: channel.id, messageId: message.id };
}

// Uma atualização por vez em cada painel (evita reenviar o mesmo painel duas vezes)
const queues = new Map();

// Edita todos os painéis já enviados para refletir a configuração atual.
// Retorna quantos continuam existindo.
function refreshTicketPanels(client, panelOrId) {
  const id = typeof panelOrId === "string" ? panelOrId : panelOrId?.id;
  const run = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(() => refreshNow(client, id));
  queues.set(id, run);
  return run.finally(() => {
    if (queues.get(id) === run) queues.delete(id);
  });
}

async function refreshNow(client, id) {
  const panel = await getPanel(id);
  if (!panel) return 0;

  const media = await loadTicketMedia(panel, { withData: true });
  const alive = [];
  let changed = false;

  for (const ref of panel.sent) {
    try {
      const channel = await client.channels.fetch(ref.channelId);
      const message = await channel.messages.fetch(ref.messageId);
      const next = await updateSentPanel(channel, message, panel, media);
      if (next.messageId !== ref.messageId) changed = true;
      alive.push(next);
    } catch (err) {
      // 10003 = canal apagado, 10008 = mensagem apagada: para de acompanhar. Outros erros: mantém.
      if (err.code !== 10003 && err.code !== 10008) alive.push(ref);
    }
  }

  if (changed || alive.length !== panel.sent.length) await updatePanel(panel.id, { sent: alive });
  return alive.length;
}

// Apaga as mensagens enviadas do painel. Retorna quantas foram apagadas.
async function deleteSentPanels(client, panel) {
  let removed = 0;
  for (const ref of panel.sent) {
    try {
      const channel = await client.channels.fetch(ref.channelId);
      const message = await channel.messages.fetch(ref.messageId);
      await message.delete();
      removed++;
    } catch {
      // já apagada
    }
  }
  await updatePanel(panel.id, { sent: [] });
  return removed;
}

module.exports = { sendTicketPanel, refreshTicketPanels, deleteSentPanels };
