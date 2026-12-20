const { ensureColorEmojis } = require("../utils/msgBuilder/colorEmojis");

// Ao ligar: garante as bolinhas coloridas do select de cor do /mensagem (emojis do aplicativo).
module.exports = {
  name: "clientReady",
  once: true,
  async execute(client) {
    try {
      const total = await ensureColorEmojis(client);
      console.log(`[CORES] ${total} bolinhas de cor prontas para o /mensagem`);
    } catch (err) {
      console.warn("[CORES] Seguindo sem as bolinhas coloridas:", err?.message ?? err);
    }
  },
};
