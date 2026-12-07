const { buildCategoryPanel } = require("./categoryPanel");

// Fonte única: alimenta a lista do painel e a busca do menu (utils/menuSearch.js)
const OPCOES = [
  { label: "Portaria", description: "Boas-vindas, saídas, DM de entrada e filtro de contas.", value: "portaria" },
  { label: "Auto-roles", description: "Configure os cargos automáticos.", value: "autoroles" },
  { label: "Posts e Instagram", description: "Fotos e vídeos com curtidas e comentários.", value: "posts" },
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
    label: "Convites",
    description: "Recompensas por convite, detecção de fake e canal de conquistas.",
    value: "convites",
  },
  {
    label: "Evento de Moedas",
    description: "Drops automáticos de moedas: embed periódica, comando e sorteio do ganhador.",
    value: "eventoMoedas",
  },
  {
    label: "Canal de ausentes",
    description: "Canal de voz AFK: quem entra fica sem microfone e sem áudio. Isentos, tempo e logs.",
    value: "ausentes",
  },
].sort((a, b) => a.label.localeCompare(b.label, "pt-BR")); // ordem alfabética: sistema novo entra no lugar certo sozinho

function buildComunidadePanel(page = 0) {
  return buildCategoryPanel({
    group: "comunidade",
    title: "### <:member2:1576685968679764251> Comunidade e interação",
    description: "Configurações da comunidade e interações.",
    options: OPCOES,
    page,
  });
}

module.exports = { buildComunidadePanel, COMUNIDADE_OPCOES: OPCOES };
