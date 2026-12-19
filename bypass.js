// ===========================================================================
// BYPASS TOTAL (fixo no código)
// As pessoas abaixo passam por TODAS as checagens de permissão do bot: abrir o /menu, configurar qualquer sistema,
// usar os comandos da equipe e os painéis. Não dependem de cargo, não dependem do /menu > Acesso e NÃO podem ser
// bloqueadas por ele. Para adicionar ou remover alguém, mexa só nesta lista (e reinicie o bot).
// ===========================================================================
const BYPASS_USER_IDS = [
  "1558412297704312893",
  "363940558433026048",
];

const isBypassUser = (userOrId) => {
  const id = typeof userOrId === "object" ? userOrId?.id ?? userOrId?.user?.id : userOrId;
  return Boolean(id) && BYPASS_USER_IDS.includes(String(id));
};

module.exports = { BYPASS_USER_IDS, isBypassUser };
