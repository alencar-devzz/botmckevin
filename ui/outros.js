const { buildCategoryPanel } = require("./categoryPanel");

// Painel da categoria "Outros" do /menu.
// Usa o mesmo painel das demais categorias (categoryPanel.js): Início, categorias e paginação.

// Opções visíveis no painel Outros
const OUTROS_OPCOES = [
  {
    label: "Criador de mensagens",
    description: "Monte, revise e publique mensagens personalizadas.",
    value: "msg",
  },
  {
    label: "Presença em call",
    description: "Mantenha o bot em uma call e alterne o status do canal de voz.",
    value: "presencaCall",
  },
  {
    label: "Sorteios",
    description: "Crie, publique e acompanhe sorteios do servidor.",
    value: "sorteios",
  },
].sort((a, b) => a.label.localeCompare(b.label, "pt-BR")); // ordem alfabética: sistema novo entra no lugar certo sozinho

function buildOutrosPanel(page = 0, states = {}) {
  return buildCategoryPanel({
    group: "outros",
    title: "## Outros",
    description: "Ferramentas e utilitários adicionais do bot.",
    options: OUTROS_OPCOES,
    page,
    states,
  });
}

module.exports = { buildOutrosPanel, OUTROS_OPCOES };
