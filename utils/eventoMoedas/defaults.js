const MIN  = 60 * 1000;
const HOUR = 60 * MIN;

// Opções de intervalo entre eventos
const INTERVAL_OPTIONS = [
  { label: "5 minutos",   ms: 5  * MIN  },
  { label: "10 minutos",  ms: 10 * MIN  },
  { label: "15 minutos",  ms: 15 * MIN  },
  { label: "30 minutos",  ms: 30 * MIN  },
  { label: "1 hora",      ms: HOUR      },
  { label: "2 horas",     ms: 2  * HOUR },
  { label: "3 horas",     ms: 3  * HOUR },
  { label: "6 horas",     ms: 6  * HOUR },
  { label: "12 horas",    ms: 12 * HOUR },
];

// Opções de janela de participação
const WINDOW_OPTIONS = [
  { label: "15 segundos", ms: 15 * 1000 },
  { label: "30 segundos", ms: 30 * 1000 },
  { label: "45 segundos", ms: 45 * 1000 },
  { label: "1 minuto",    ms: MIN       },
  { label: "2 minutos",   ms: 2  * MIN  },
  { label: "3 minutos",   ms: 3  * MIN  },
  { label: "5 minutos",   ms: 5  * MIN  },
];

// Recompensas pré-definidas (mín · máx)
const COINS_OPTIONS = [
  { label: "10 – 50",    min: 10,  max: 50  },
  { label: "25 – 75",    min: 25,  max: 75  },
  { label: "50 – 150",   min: 50,  max: 150 },
  { label: "100 – 300",  min: 100, max: 300 },
  { label: "250 – 500",  min: 250, max: 500 },
  { label: "500 – 1000", min: 500, max: 1000},
];

// Texto padrão da embed do evento
// Variáveis: {comando} {janela} {servidor}
const DEFAULT_EMBED_TEXT = [
  "## 🪙 Evento de Moedas",
  "[separador]",
  "Um saco de moedas caiu aqui! Seja o primeiro a digitá-lo e ganhe moedas.",
  "",
  "**Digite**  `{comando}`",
  "**Tempo**  {janela}",
].join("\n");

// Texto padrão do anúncio do ganhador
// Variáveis: {ganhador} {moedas} {servidor}
const DEFAULT_WIN_TEXT = [
  "## 🪙 Temos um ganhador!",
  "[separador]",
  "{ganhador} pegou o saco de moedas e ganhou **{moedas} moedas**!",
].join("\n");

const WIN_VARIABLES = [
  ["{ganhador}", "menção do vencedor"],
  ["{moedas}",   "quantidade de moedas sorteadas"],
  ["{servidor}", "nome do servidor"],
];

const EMBED_VARIABLES = [
  ["{comando}", "o texto que a pessoa digita para participar"],
  ["{janela}",  "tempo de participação formatado"],
  ["{servidor}","nome do servidor"],
];

// Valores padrão dos ajustes novos (documentos antigos do banco não têm esses campos)
const SETTINGS_DEFAULTS = {
  deleteEmbed: false,
  embedDeleteMs: 5 * 1000,
  winSendDelayMs: 0,
  deleteWin: false,
  winDeleteMs: MIN,
  deleteTrigger: false,
  triggerDeleteMs: 0,
  closeAfterFirstMs: 0,
  walletEnabled: true,
};

// Tempo máximo aceito em cada ajuste de tempo (ms)
const MAX_DELAY = {
  embedDeleteMs: 24 * HOUR,
  winSendDelayMs: HOUR,
  winDeleteMs: 24 * HOUR,
  triggerDeleteMs: HOUR,
  closeAfterFirstMs: HOUR,
};

// Limites da recompensa digitada no modal
const COINS_LIMIT = { min: 1, max: 10_000_000 };

const LIMITS = {
  command: 50,
  winText: 3800,
  embedText: 3800,
};

// Os dois textos do sistema usam o mesmo editor (estilo n!msg). Cada um é um "bloco" salvo em um campo.
const TARGETS = {
  embed: {
    field: "block",
    title: "Mensagem do evento",
    intro: "A mensagem que aparece no canal quando o evento começa.",
    defaultText: DEFAULT_EMBED_TEXT,
    variables: EMBED_VARIABLES,
    maxText: LIMITS.embedText,
    defaultColor: null,
    sample: "evento",
  },
  win: {
    field: "winBlock",
    title: "Mensagem do ganhador",
    intro: "A mensagem enviada quando o evento termina e alguém ganha.",
    defaultText: DEFAULT_WIN_TEXT,
    variables: WIN_VARIABLES,
    maxText: LIMITS.winText,
    defaultColor: "verde",
    sample: "ganhador",
  },
};

module.exports = {
  MIN, HOUR,
  INTERVAL_OPTIONS, WINDOW_OPTIONS, COINS_OPTIONS,
  DEFAULT_EMBED_TEXT, DEFAULT_WIN_TEXT,
  WIN_VARIABLES, EMBED_VARIABLES,
  LIMITS, TARGETS,
  SETTINGS_DEFAULTS, MAX_DELAY, COINS_LIMIT,
};
