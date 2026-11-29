const { Schema, model, models } = require("mongoose");

// Configuração global do Evento de Moedas de um servidor.
// Um documento por servidor (guildId único).

const blockSchema = new Schema(
  {
    text:  { type: String, default: "" },
    image: { type: String, default: null }, // "db:<id>" ou link
    thumb: { type: String, default: null },
    color: { type: String, default: null }, // nome da cor pronta, #RRGGBB ou "none" (sem cor)
    layout: { type: String, default: "box" }, // box | plain | image (mesmos formatos do n!msg)
    wide:  { type: Boolean, default: false }, // espaçamento amplo nos separadores
    mode:  { type: String, default: "v2" },   // v2 = Componentes V2 · embed = embed clássica do Discord
  },
  { _id: false }
);

const eventoMoedasSchema = new Schema(
  {
    guildId: { type: String, required: true, unique: true, index: true },

    // ---- ativação ----
    enabled: { type: Boolean, default: false },

    // ---- canal onde a embed é enviada ----
    channelId: { type: String, default: "" },

    // ---- embed do evento ----
    // Usa o mesmo formato "blocos" do msgBuilder para aproveitar o editor visual.
    block: { type: blockSchema, default: () => ({}) },

    // ---- comando para participar ----
    command: { type: String, default: "pegar" }, // sem prefixo; ex.: "pegar" → n!pegar

    // ---- emoji que o bot reage nas mensagens dos participantes ----
    reactionEmoji: { type: String, default: "🪙" }, // emoji unicode ou "<:nome:id>"

    // ---- intervalo entre eventos (ms) ----
    intervalMs: { type: Number, default: 30 * 60 * 1000 }, // 30 min

    // ---- janela de participação após a embed (ms) ----
    windowMs: { type: Number, default: 60 * 1000 }, // 60 s

    // ---- comando /carteira ----
    // false = o /carteira responde que está desativado (as moedas continuam sendo creditadas normalmente)
    walletEnabled: { type: Boolean, default: true },

    // ---- encerrar depois do 1º comando (ms) ----
    // 0 = desligado (o evento vai até o fim da janela). Acima de 0: quando a primeira pessoa digita o comando,
    // o evento encerra e sorteia o ganhador depois desse tempo (nunca passa do fim da janela).
    closeAfterFirstMs: { type: Number, default: 0 },

    // ---- recompensa ----
    coinsMin: { type: Number, default: 50 },
    coinsMax: { type: Number, default: 150 },

    // ---- limpeza automática de mensagens ----
    // Tempos em ms. 0 = na hora. Contados a partir do fim do evento (embed e envio do ganhador),
    // do envio da mensagem do ganhador (winDeleteMs) ou da mensagem de quem digitou o comando (triggerDeleteMs).
    deleteEmbed:     { type: Boolean, default: false }, // apagar a embed do evento quando ele termina
    embedDeleteMs:   { type: Number,  default: 5 * 1000 },
    winSendDelayMs:  { type: Number,  default: 0 },     // espera entre o fim do evento e o envio do ganhador
    deleteWin:       { type: Boolean, default: false }, // apagar a mensagem do ganhador
    winDeleteMs:     { type: Number,  default: 60 * 1000 },
    deleteTrigger:   { type: Boolean, default: false }, // apagar a mensagem de quem digitou o comando
    triggerDeleteMs: { type: Number,  default: 0 },

    // ---- mensagem do ganhador (mesmo editor da embed do evento) ----
    // Variáveis: {ganhador} {moedas} {servidor}
    winBlock: { type: blockSchema, default: () => ({}) },

    // legado: migrados para winBlock na primeira leitura (utils/eventoMoedas/store.js)
    winText: { type: String, default: "" },
    winColor: { type: String, default: null },

    // ---- estado interno do evento em andamento ----
    // (atualizado em tempo real pelo engine — não configurável pelo usuário)
    activeMessageId: { type: String, default: "" },
    activeChannelId: { type: String, default: "" },
    activeAt:        { type: Date,   default: null },   // quando a embed foi enviada
    participants:    { type: [String], default: [] },   // userIds que digitaram o comando
  },
  { timestamps: true }
);

module.exports = models.EventoMoedas || model("EventoMoedas", eventoMoedasSchema);
