const { buildCategoryPanel } = require("./categoryPanel");

// Categoria "Geral" do /menu: sistemas básicos do servidor.
// Fonte única: alimenta a lista do painel e a busca do menu (utils/menuSearch.js).
// Para adicionar um sistema: inclua um item aqui e trate o value em openGeralOption (handlers/selectHandlers.js).
const OPCOES = [
  {
    label: "Logs e registros",
    description: "Mensagens, banimentos, calls, canais, cargos e mais.",
    value: "logs",
  },
  {
    label: "Portaria",
    description: "Boas-vindas, saídas, DM de entrada e filtro de contas.",
    value: "portaria",
  },
  {
    label: "Autoroles",
    description: "Configure os cargos automáticos.",
    value: "autoroles",
  },
  {
    label: "Convites",
    description: "Recompensas por convite, detecção de fake e canal de conquistas.",
    value: "convites",
  },
].sort((a, b) => a.label.localeCompare(b.label, "pt-BR")); // ordem alfabética: sistema novo entra no lugar certo sozinho

function buildGeralPanel(page = 0, states = {}) {
  return buildCategoryPanel({
    group: "geral",
    title: "### Geral",
    description: "Logs, portaria, autoroles e convites do servidor.",
    options: OPCOES,
    page,
    states,
  });
}

module.exports = { buildGeralPanel, GERAL_OPCOES: OPCOES };
