const { ALL_STAFF_ROLE_IDS } = require("../utils/staffRoles");
const { fail, denied } = require("../utils/notice");
const { listPanels } = require("../utils/ticketPanelStore");
const { sendTicketPanel } = require("../utils/ticketPanels");

const normalize = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

module.exports = {
  name: "ticket",
  // Uso: n!ticket [nome do painel]
  async execute(message, args = []) {
    if (!message.guild || !message.member) return;

    // Apenas os cargos da equipe podem usar o comando
    const staffIds = Array.isArray(ALL_STAFF_ROLE_IDS) ? ALL_STAFF_ROLE_IDS : [];
    const isStaff = staffIds.some((id) => message.member.roles.cache.has(id));
    if (!isStaff) {
      return denied(message.channel, "Este comando é só para a equipe.");
    }

    try {
      const panels = await listPanels(message.guild.id);
      if (!Array.isArray(panels) || panels.length === 0) {
        return fail(message.channel, "Nenhum painel de tickets foi criado ainda. Crie um em Menu > Moderação > Tickets."
        );
      }

      const typed = args.join(" ");
      const query = normalize(typed);
      const names = panels.map((p) => "`" + p.name + "`").join(", ");
      let panel = null;

      if (query) {
        panel =
          panels.find((p) => normalize(p.name) === query) ??
          panels.find((p) => normalize(p.name).includes(query));
        if (!panel) {
          return fail(message.channel,
            "Não encontrei um painel chamado \"" + typed + "\". Painéis: " + names
          );
        }
      } else if (panels.length === 1) {
        panel = panels[0];
      } else {
        return fail(message.channel,
          "Há " + panels.length + " painéis. Informe o nome: `n!ticket nome do painel`. Painéis: " + names
        );
      }

      message.delete().catch(() => {});
      await sendTicketPanel(message.channel, panel);
    } catch (err) {
      console.error("[ticket] Erro ao enviar painel:", err);
      return fail(message.channel, "Ocorreu um erro ao enviar o painel de tickets.");
    }
  },
};