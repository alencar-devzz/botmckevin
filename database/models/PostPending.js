const { Schema, model } = require("mongoose");

// Post aguardando aprovação no canal de moderação (messageId = mensagem enviada na moderação)
const postPendingSchema = new Schema({
  guildId: { type: String, required: true },
  feedId: { type: String, required: true },
  messageId: { type: String, required: true, unique: true },
  channelId: { type: String, required: true }, // canal do feed onde o post será publicado
  authorId: { type: String, required: true },
  content: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now },
});

module.exports = model("PostPending", postPendingSchema);
