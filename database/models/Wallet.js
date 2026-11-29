const { Schema, model, models } = require("mongoose");

// Carteira de moedas de cada pessoa em cada servidor.
// Um documento por (guildId, userId). Todo sistema que dá moedas (Evento de Moedas e os futuros)
// credita aqui pelo utils/carteira/store.js, e o /carteira lê o saldo daqui.
const walletSchema = new Schema(
  {
    guildId: { type: String, required: true },
    userId: { type: String, required: true },
    balance: { type: Number, default: 0, min: 0 }, // saldo atual de moedas
    totalEarned: { type: Number, default: 0 },     // total já ganho (nunca diminui)
  },
  { timestamps: true }
);

walletSchema.index({ guildId: 1, userId: 1 }, { unique: true });

module.exports = models.Wallet || model("Wallet", walletSchema);
