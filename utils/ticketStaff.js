// Painel staff dos tickets: textos, opções e ajustes padrão.
// TUDO aqui é editável pelo /menu > Moderação > Sistema de tickets > (painel) > Painel staff.
// Valor ausente (null/undefined) = usa o padrão daqui | "" = a pessoa deixou SEM texto de propósito.

const ACTIONS = ["mention", "add", "remove", "call"];

// Formato da mensagem enviada ao autor (Mencionar autor)
const MENTION_FORMATS = {
  v2: { label: "Componentes V2", description: "Container com a menção em cima (padrão)." },
  embed: { label: "Embed", description: "Embed tradicional, com a menção fora dela." },
  text: { label: "Texto puro", description: "Mensagem simples, sem container nem embed." },
};

// Campos de texto. blankable = pode ficar sem texto ("-" no modal). Os demais voltam ao padrão se ficarem vazios.
const FIELDS = {
  // ----- botão e menu -----
  buttonLabel: { label: "Texto do botão", desc: "Botão cinza que aparece quando o ticket é assumido.", def: "Painel staff", max: 80 },
  menuTitle: { label: "Título do menu", desc: "Título do container do menu. Texto livre.", def: "## Painel staff", max: 200, blankable: true },
  menuDescription: {
    label: "Descrição do menu",
    desc: "Texto abaixo do título. Texto livre.",
    def: "-# Escolha uma ação para gerenciar este ticket.",
    max: 500,
    blankable: true,
    paragraph: true,
  },
  placeholder: { label: "Placeholder do select", desc: "Texto do select antes de escolher.", def: "Selecione uma ação", max: 100 },

  // ----- entradas do menu -----
  optMentionLabel: { label: "Nome da opção", desc: "Nome que aparece no select.", def: "Mencionar autor", max: 100 },
  optMentionDesc: {
    label: "Descrição da opção",
    desc: "Vazio = padrão. - (traço) = sem descrição.",
    def: "Chama o autor do ticket para comparecer aqui.",
    max: 100,
    blankable: true,
  },
  optMentionEmoji: { label: "Emoji (opcional)", desc: "Emoji unicode ou do servidor (<:nome:id>).", def: "", max: 60, emoji: true },

  optAddLabel: { label: "Nome da opção", desc: "Nome que aparece no select.", def: "Adicionar membro", max: 100 },
  optAddDesc: {
    label: "Descrição da opção",
    desc: "Vazio = padrão. - (traço) = sem descrição.",
    def: "Adiciona uma pessoa ao ticket para ajudar no atendimento.",
    max: 100,
    blankable: true,
  },
  optAddEmoji: { label: "Emoji (opcional)", desc: "Emoji unicode ou do servidor (<:nome:id>).", def: "", max: 60, emoji: true },

  optRemoveLabel: { label: "Nome da opção", desc: "Nome que aparece no select.", def: "Remover membro", max: 100 },
  optRemoveDesc: {
    label: "Descrição da opção",
    desc: "Vazio = padrão. - (traço) = sem descrição.",
    def: "Remove do ticket uma pessoa que foi adicionada.",
    max: 100,
    blankable: true,
  },
  optRemoveEmoji: { label: "Emoji (opcional)", desc: "Emoji unicode ou do servidor (<:nome:id>).", def: "", max: 60, emoji: true },

  optCallLabel: { label: "Nome da opção", desc: "Nome que aparece no select.", def: "Criar call", max: 100 },
  optCallDesc: {
    label: "Descrição da opção",
    desc: "Vazio = padrão. - (traço) = sem descrição.",
    def: "Cria uma call de voz para conversar sobre este ticket.",
    max: 100,
    blankable: true,
  },
  optCallEmoji: { label: "Emoji (opcional)", desc: "Emoji unicode ou do servidor (<:nome:id>).", def: "", max: 60, emoji: true },

  // ----- mencionar autor -----
  mentionModalTitle: { label: "Título da janela", desc: "Título do modal onde se escreve o recado.", def: "Mencionar autor", max: 45 },
  mentionModalLabel: { label: "Nome do campo", desc: "Texto acima do campo de mensagem.", def: "Mensagem (opcional)", max: 45 },
  mentionModalPlaceholder: {
    label: "Dica dentro do campo",
    desc: "Texto cinza dentro do campo de mensagem.",
    def: "Escreva o recado que o autor vai receber.",
    max: 100,
  },
  mentionText: {
    label: "Mensagem enviada ao autor",
    desc: "Variáveis: {user} {staff} {message} {server}",
    def: "Olá {user}\n-# {message}",
    max: 1000,
    blankable: true,
    paragraph: true,
  },
  mentionDefaultMessage: {
    label: "Recado quando não digitam nada",
    desc: "Vira o {message}. Variáveis: {user} {staff} {server}",
    def: "Você é aguardado(a) neste ticket. Por favor, compareça assim que puder para continuarmos o atendimento.",
    max: 500,
    paragraph: true,
  },
  mentionDone: {
    label: "Confirmação para a staff",
    desc: "Resposta privada depois de mencionar. Texto livre.",
    def: "Autor mencionado com sucesso.",
    max: 300,
    blankable: true,
  },

  // ----- adicionar membro -----
  addTitle: { label: "Título", desc: "Título do container. Texto livre.", def: "## Adicionar membro", max: 200, blankable: true },
  addDescription: {
    label: "Descrição",
    desc: "Texto abaixo do título. Texto livre.",
    def: "-# Selecione quem você quer adicionar a este ticket.",
    max: 500,
    blankable: true,
    paragraph: true,
  },
  addPlaceholder: { label: "Placeholder do select", desc: "Texto do select de pessoas.", def: "Selecione os membros", max: 150 },
  addDone: {
    label: "Mensagem de sucesso",
    desc: "Variáveis: {users} {staff}",
    def: "{users} adicionado(s) ao ticket por {staff}.",
    max: 500,
    blankable: true,
    paragraph: true,
  },
  addSkipped: {
    label: "Mensagem de ignorados",
    desc: "Quem já estava no ticket ou não deu para adicionar. Variável: {users}",
    def: "-# Não adicionados (já estão no ticket, são bots ou deu erro): {users}",
    max: 500,
    blankable: true,
    paragraph: true,
  },

  // ----- remover membro -----
  removeTitle: { label: "Título", desc: "Título do container. Texto livre.", def: "## Remover membro", max: 200, blankable: true },
  removeDescription: {
    label: "Descrição",
    desc: "Texto abaixo do título. Texto livre.",
    def: "-# Selecione quem você quer remover deste ticket.",
    max: 500,
    blankable: true,
    paragraph: true,
  },
  removePlaceholder: { label: "Placeholder do select", desc: "Texto do select de pessoas.", def: "Selecione os membros", max: 150 },
  removeDone: {
    label: "Mensagem de sucesso",
    desc: "Variáveis: {users} {staff}",
    def: "{users} removido(s) do ticket por {staff}.",
    max: 500,
    blankable: true,
    paragraph: true,
  },
  removeEmpty: {
    label: "Mensagem sem ninguém para remover",
    desc: "Quando ninguém foi adicionado pelo Painel staff.",
    def: "Ninguém foi adicionado a este ticket pelo Painel staff ainda.",
    max: 300,
    paragraph: true,
  },

  // ----- criar call -----
  callNameTemplate: {
    label: "Nome da call",
    desc: "Variáveis: {ticket} (nome do tópico) {username} {number}",
    def: "{ticket}",
    max: 100,
  },
  callCreated: {
    label: "Mensagem ao criar",
    desc: "Resposta privada. Variáveis: {call} {ticket} {staff} {user}",
    def: "Call criada: {call}",
    max: 300,
    blankable: true,
  },
  callExists: {
    label: "Mensagem se já existe",
    desc: "Variáveis: {call} {ticket} {staff} {user}",
    def: "Este ticket já possui uma call: {call}",
    max: 300,
    blankable: true,
  },
  callButtonLabel: { label: "Texto do botão de entrar", desc: "Botão que leva até a call.", def: "Entrar na call", max: 80 },
  callAnnounce: {
    label: "Aviso no ticket",
    desc: "Enviado no tópico. - (traço) = não avisar. {staff} {user} {call}",
    def: "{staff} criou uma call privada para este ticket: {call}",
    max: 400,
    blankable: true,
  },

  // ----- avisos gerais -----
  noPermission: {
    label: "Sem permissão",
    desc: "Quando a pessoa não pode usar a opção/painel.",
    def: "Você não tem permissão para usar esta opção.",
    max: 300,
    paragraph: true,
  },
  noActions: {
    label: "Nenhuma ação disponível",
    desc: "Quando não sobra nenhuma opção para a pessoa.",
    def: "Nenhuma ação está disponível para você neste ticket.",
    max: 300,
    paragraph: true,
  },
  backLabel: { label: "Texto do botão Voltar", desc: "Botão que volta ao menu do Painel staff.", def: "Voltar", max: 80 },
  actionError: {
    label: "Erro ao adicionar/remover",
    desc: "Quando não foi possível concluir a ação.",
    def: "Não consegui concluir essa ação. Verifique minhas permissões e tente novamente.",
    max: 300,
    paragraph: true,
  },
  callError: {
    label: "Erro ao criar a call",
    desc: "Quando não foi possível criar a call.",
    def: "Não consegui criar a call. Verifique se eu tenho permissão de gerenciar canais.",
    max: 300,
    paragraph: true,
  },
};

// Grupos editados por um modal (no máximo 5 campos cada). section = tela do /menu para onde volta.
const GROUPS = {
  geral: { title: "Botão e menu", modal: "Botão e menu do Painel staff", section: "sp_geral", fields: ["buttonLabel", "menuTitle", "menuDescription", "placeholder"] },
  menu_mention: { title: "Opção 1 · Mencionar autor", modal: "Opção: mencionar autor", section: "sp_menu", fields: ["optMentionLabel", "optMentionDesc", "optMentionEmoji"] },
  menu_add: { title: "Opção 2 · Adicionar membro", modal: "Opção: adicionar membro", section: "sp_menu", fields: ["optAddLabel", "optAddDesc", "optAddEmoji"] },
  menu_remove: { title: "Opção 3 · Remover membro", modal: "Opção: remover membro", section: "sp_menu", fields: ["optRemoveLabel", "optRemoveDesc", "optRemoveEmoji"] },
  menu_call: { title: "Opção 4 · Criar call", modal: "Opção: criar call", section: "sp_menu", fields: ["optCallLabel", "optCallDesc", "optCallEmoji"] },
  mention_modal: { title: "Janela do recado", modal: "Janela do recado", section: "sp_mencionar", fields: ["mentionModalTitle", "mentionModalLabel", "mentionModalPlaceholder"] },
  mention_text: { title: "Mensagens do mencionar", modal: "Mensagens do mencionar", section: "sp_mencionar", fields: ["mentionText", "mentionDefaultMessage", "mentionDone"] },
  add: { title: "Textos de adicionar membro", modal: "Textos de adicionar membro", section: "sp_adicionar", fields: ["addTitle", "addDescription", "addPlaceholder", "addDone", "addSkipped"] },
  remove: { title: "Textos de remover membro", modal: "Textos de remover membro", section: "sp_remover", fields: ["removeTitle", "removeDescription", "removePlaceholder", "removeDone", "removeEmpty"] },
  call: { title: "Textos da call", modal: "Textos da call", section: "sp_call", fields: ["callNameTemplate", "callCreated", "callExists", "callButtonLabel", "callAnnounce"] },
  msgs: { title: "Avisos e erros", modal: "Avisos e erros", section: "sp_msgs", fields: ["noPermission", "noActions", "backLabel", "actionError", "callError"] },
};

// Liga/desliga. Padrão: tudo ligado.
const TOGGLES = {
  enabled: {
    title: "Painel staff",
    desc: "Mostra o botão quando o ticket é assumido.",
    section: "painelstaff",
  },
  askMessage: {
    title: "Pedir mensagem ao mencionar",
    desc: "Abre uma janela para escrever o recado. Desligado, usa o recado padrão.",
    section: "sp_mencionar",
  },
  callPrivate: {
    title: "Call privada",
    desc: "Só o autor, a equipe e quem estiver no ticket entram na call.",
    section: "sp_call",
  },
  callDeleteOnClose: {
    title: "Apagar a call ao finalizar o ticket",
    desc: "A call some junto com o ticket.",
    section: "sp_call",
  },
  callAuthor: {
    title: "Autor pode criar a call",
    desc: "Deixa o autor do ticket usar a opção de criar call.",
    section: "sp_call",
  },
};

// Opções do menu (ligar/desligar cada uma). Chave do toggle = opt + nome
const OPTION_TOGGLES = {
  mention: "optMention",
  add: "optAdd",
  remove: "optRemove",
  call: "optCall",
};
const OPTION_NAMES = { mention: "Mencionar autor", add: "Adicionar membro", remove: "Remover membro", call: "Criar call" };
const OPTION_FIELDS = { mention: "Mention", add: "Add", remove: "Remove", call: "Call" };

// Subtelas do /menu
const SUBTABS = {
  sp_geral: {
    title: "Botão e menu",
    hint: "o botão cinza e o menu que ele abre",
    items: [["toggle", "enabled"], ["group", "geral"], ["color", "staffMenuColor"]],
  },
  sp_menu: {
    title: "Opções do menu",
    hint: "nome, descrição e emoji de cada opção",
    items: [["group", "menu_mention"], ["group", "menu_add"], ["group", "menu_remove"], ["group", "menu_call"]],
  },
  sp_mencionar: {
    title: "Mencionar autor",
    hint: "janela do recado e mensagem enviada",
    items: [["toggle", "askMessage"], ["format"], ["group", "mention_modal"], ["group", "mention_text"], ["color", "staffMentionColor"]],
  },
  sp_adicionar: { title: "Adicionar membro", hint: "textos do seletor de pessoas", items: [["group", "add"]] },
  sp_remover: { title: "Remover membro", hint: "textos do seletor de pessoas adicionadas", items: [["group", "remove"]] },
  sp_call: {
    title: "Criar call",
    hint: "call de voz do ticket",
    items: [["toggle", "callPrivate"], ["toggle", "callDeleteOnClose"], ["toggle", "callAuthor"], ["group", "call"], ["category"]],
  },
  sp_msgs: { title: "Avisos e erros", hint: "sem permissão, erros e botão Voltar", items: [["group", "msgs"], ["color", "staffResultColor"]] },
};

const COLOR_TITLES = {
  staffMenuColor: "Cor do menu do Painel staff",
  staffMentionColor: "Cor da mensagem de menção",
  staffResultColor: "Cor das respostas do Painel staff",
};

const COLOR_LABELS = {
  staffMenuColor: ["Cor do menu", "Barra lateral do menu do Painel staff"],
  staffMentionColor: ["Cor da menção", "Barra lateral da mensagem enviada ao autor"],
  staffResultColor: ["Cor das respostas", "Barra lateral das respostas, avisos e da call"],
};

// Junta o que está salvo com os padrões
function resolveStaff(raw) {
  const d = raw ?? {};
  const out = {};

  for (const [key, spec] of Object.entries(FIELDS)) {
    const value = d[key];
    if (value == null) out[key] = spec.def;
    // Campo obrigatório vazio volta ao padrão; só os "blankable" podem ficar sem texto
    else if (value === "" && !spec.blankable && !spec.emoji) out[key] = spec.def;
    else out[key] = String(value);
  }

  for (const key of Object.keys(TOGGLES)) out[key] = d[key] !== false;
  for (const key of Object.values(OPTION_TOGGLES)) out[key] = d[key] !== false;
  out.callCategoryId = d.callCategoryId || null;
  out.mentionFormat = MENTION_FORMATS[d.mentionFormat] ? d.mentionFormat : "v2";

  return out;
}

module.exports = {
  ACTIONS,
  MENTION_FORMATS,
  FIELDS,
  GROUPS,
  TOGGLES,
  OPTION_TOGGLES,
  OPTION_NAMES,
  OPTION_FIELDS,
  SUBTABS,
  COLOR_TITLES,
  COLOR_LABELS,
  resolveStaff,
};
