const { buildCategoryPanel } = require("./categoryPanel");

// Categoria "Self" do /menu (fica abaixo de Moderação).
// Fonte única: alimenta a lista do painel e a busca do menu (utils/menuSearch.js).
// Para adicionar um sistema: inclua um item aqui e trate o value em openSelfOption (handlers/selectHandlers.js).
const OPCOES = [
  {
    label: "Cargos por perfil",
    description: "Verificação de bio, status e pronomes com cargos automáticos.",
    value: "bio_panel",
    emoji: { name: "🪪" },
  },
  {
    label: "Cargos por tag",
    description: "Cargo automático para quem usa a tag do servidor no perfil.",
    value: "tag_panel",
  },
].sort((a, b) => a.label.localeCompare(b.label, "pt-BR")); // ordem alfabética: sistema novo entra no lugar certo sozinho

function buildSelfPanel(page = 0, states = {}) {
  return buildCategoryPanel({
    group: "self",
    title: "### Self",
    description: "Configurações do Self.",
    options: OPCOES,
    page,
    states,
  });
}

module.exports = { buildSelfPanel, SELF_OPCOES: OPCOES };
