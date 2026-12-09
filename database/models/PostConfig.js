const { Schema, model } = require("mongoose");

// Configuração de um botão do post (emoji / cor / posição)
// emoji: null = emoji padrão | "<:nome:id>" | "<a:nome:id>"
// style: secondary (cinza, sem cor) | primary (azul) | success (verde) | danger (vermelho)
// position: "top" (canto direito, em cima da embed) | "bottom" (linha de botões)
const buttonSchema = {
  emoji: { type: String, default: null },
  style: { type: String, default: "secondary" },
  position: { type: String, default: "bottom" },
};

// Um feed: cada painel tem canal, regras e publicação próprios
const feedSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, default: "Feed" },
    enabled: { type: Boolean, default: false },
    channelId: { type: String, default: null },
    moderationChannelId: { type: String, default: null },
    approval: { type: Boolean, default: false }, // aprovação 2FA (exige canal de moderação)
    template: { type: String, default: "container" }, // container | text
    modRoleIds: { type: [String], default: [] }, // podem apagar posts de outros membros
  },
  { _id: false }
);

// Configuração do sistema "Posts e Instagram" por servidor
const postConfigSchema = new Schema({
  guildId: { type: String, required: true, unique: true },
  // Campos antigos (um canal só): viram o "Feed principal" automaticamente enquanto "feeds" não existir
  channelId: { type: String, default: null },
  enabled: { type: Boolean, default: true },

  feeds: { type: [feedSchema], default: undefined },

  buttons: {
    like: { ...buttonSchema },
    comment: { ...buttonSchema },
    view: { ...buttonSchema, position: { type: String, default: "top" } },
    delete: { ...buttonSchema },
  },
  // Menu de remover o próprio comentário (aparece só para quem tem comentário no post)
  commentDelete: {
    enabled: { type: Boolean, default: true },
    placeholder: { type: String, default: null },
    text: { type: String, default: null },
    emoji: { type: String, default: null },
  },
  order: { type: [String], default: undefined },
  rowPosition: { type: String, default: "below" },
});

module.exports = model("PostConfig", postConfigSchema);
