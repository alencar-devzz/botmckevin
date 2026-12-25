const { buildCategoryPanel } = require("./categoryPanel");

// Fonte única: alimenta a lista do painel e a busca do menu (utils/menuSearch.js)
const OPCOES = [
  { label: "Emojis", description: "Importe, envie, veja e exclua emojis do servidor.", value: "emojis" },
  { label: "Figurinhas", description: "Importe, envie, veja e exclua figurinhas do servidor.", value: "figurinhas" },
  { label: "Redes sociais", description: "Fotos e vídeos com curtidas e comentários.", value: "posts" },
  {
    label: "Gerenciador de calls",
    description: "Quem está em qualquer call gerencia ela pelo painel. Acesso, cargos e visual.",
    value: "calls",
  },
  {
    label: "Comando cl",
    description: "Apaga as mensagens de quem digita cl ou da pessoa respondida/citada.",
    value: "cl",
  },
  {
    label: "Comando spotify",
    description: "Card da música do Spotify. Uso, aparência, botões, letra e comportamento.",
    value: "spotify",
  },
  {
    label: "Canal de ausentes",
    description: "Canal de voz AFK: quem entra fica sem microfone e sem áudio. Isentos, tempo e logs.",
    value: "ausentes",
  },
].sort((a, b) => a.label.localeCompare(b.label, "pt-BR")); // ordem alfabética: sistema novo entra no lugar certo sozinho

function buildComunidadePanel(page = 0, states = {}) {
  return buildCategoryPanel({
    group: "comunidade",
    title: "### <:member:1584707391277244617> Comunidade",
    description: "Configurações da comunidade e interações.",
    options: OPCOES,
    page,
    states,
  });
}

module.exports = { buildComunidadePanel, COMUNIDADE_OPCOES: OPCOES };
