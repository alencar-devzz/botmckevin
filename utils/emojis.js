// Emojis dos botões do sistema de posts.
// Para mostrar o ícone do Instagram ao lado da menção no topo do post,
// preencha "instagram" com { name: "nome_do_emoji", id: "ID_DO_EMOJI" }.
const EMOJIS = {
  like: { name: "emoji_5", id: "1576686169037607084" },
  comment: { name: "emoji_7", id: "1576686174548922469" },
  delete: { name: "emoji_6", id: "1576686180311769118" },
  view: { name: "emoji_4", id: "1576686186045636769" },
  instagram: null,
};

function emojiMarkup(emoji) {
  return emoji ? `<:${emoji.name}:${emoji.id}> ` : "";
}

module.exports = { EMOJIS, emojiMarkup };
