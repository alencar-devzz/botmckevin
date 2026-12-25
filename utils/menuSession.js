// O /menu não expira: os botões, selects e modais continuam funcionando enquanto a mensagem efêmera existir.
// Aqui só ficam anotadas quais mensagens são o menu principal.
const menuMessages = new Set(); // ids das mensagens do /menu

// message: a resposta efêmera já enviada
function startMenuSession(message) {
  menuMessages.add(message.id);
}

// Página da lista de sistemas (Comunidade/Moderação) em que a pessoa estava, para o Voltar cair nela
const categoryPages = new Map(); // `${messageId}:${group}` -> página
const MAX_REMEMBERED = 500;

function rememberCategoryPage(messageId, group, page) {
  if (!messageId) return;
  const key = `${messageId}:${group}`;
  categoryPages.delete(key);
  categoryPages.set(key, page);
  if (categoryPages.size > MAX_REMEMBERED) categoryPages.delete(categoryPages.keys().next().value);
}

const recallCategoryPage = (messageId, group) => categoryPages.get(`${messageId}:${group}`) ?? 0;

// A mensagem é o /menu? Usado pelo Criador de mensagens para mostrar a navegação do painel
const isMenuMessage = (interaction) => Boolean(interaction.message?.id && menuMessages.has(interaction.message.id));

module.exports = { startMenuSession, isMenuMessage, rememberCategoryPage, recallCategoryPage };
