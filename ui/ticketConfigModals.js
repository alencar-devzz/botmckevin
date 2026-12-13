const { TextInputStyle, LabelBuilder, FileUploadBuilder, CheckboxGroupBuilder } = require("discord.js");
const {
  MAX_IMAGES,
  DEFAULTS,
  BUTTON_STYLES,
  COLOR_PRESETS,
  ARCHIVE_OPTIONS,
  colorToHex,
} = require("../utils/ticketSettings");
const { clip, textLabel, selectLabel, modal } = require("./modalHelpers");
const { FIELDS: STAFF_FIELDS, GROUPS: STAFF_GROUPS, COLOR_TITLES: STAFF_COLOR_TITLES } = require("../utils/ticketStaff");

// Select "sem texto padrão": marcados = o campo, se ficar vazio, não usa o padrão e fica sem texto.
// Os ids (value) são os mesmos ids dos campos de texto do modal. Ocupa 1 dos 5 espaços do modal.
function blankSelect(items) {
  return selectLabel({
    id: "blank",
    label: "Não usar texto padrão",
    description: "Marque o que deve ficar SEM texto. Só vale para campos deixados vazios.",
    min: 0,
    max: items.length,
    required: false,
    options: items.map((i) => ({ label: i.label, value: i.id, default: i.blank })),
  });
}

// ---------- novo painel / renomear ----------

function buildNewPanelModal() {
  return modal(
    "tcfg_modal_new",
    "Novo painel de tickets",
    textLabel({
      id: "name",
      label: "Nome do painel",
      description: "Só você e a equipe veem esse nome.",
      max: 50,
      required: true,
      placeholder: "Ex: Atendimento geral",
    }),
    selectLabel({
      id: "mode",
      label: "Como o ticket será aberto?",
      description: "Você pode mudar isso depois.",
      options: [
        {
          label: "Select menu com opções",
          description: "O membro escolhe uma categoria na lista.",
          value: "select",
          default: true,
        },
        {
          label: "Botão",
          description: "Um clique abre o ticket.",
          value: "button",
        },
      ],
    })
  );
}

function buildRenameModal(panel) {
  return modal(
    `tcfg_modal_x_rename:${panel.id}`,
    "Renomear painel",
    textLabel({
      id: "name",
      label: "Nome do painel",
      max: 50,
      required: true,
      value: panel.name,
    })
  );
}

// ---------- aparência ----------

function buildAppearanceTextModal(panel) {
  return modal(
    `tcfg_modal_a_text:${panel.id}`,
    "Textos do painel",
    textLabel({
      id: "title",
      label: "Título (opcional)",
      max: 100,
      value: panel.title,
      placeholder: "Ex: Central de atendimento",
    }),
    textLabel({
      id: "description",
      label: "Descrição (opcional)",
      style: TextInputStyle.Paragraph,
      max: 1000,
      value: panel.description,
      placeholder: "Ex: Selecione abaixo o motivo do seu contato.",
    }),
    textLabel({
      id: "footer",
      label: "Rodapé (opcional)",
      description: "Texto pequeno no fim do painel.",
      max: 200,
      value: panel.footer,
      placeholder: "Ex: Atendimento todos os dias, das 10h às 22h",
    })
  );
}

function buildColorModal(panel) {
  const current = Object.entries(COLOR_PRESETS).find(([, c]) => c.value === panel.color)?.[0];
  return modal(
    `tcfg_modal_a_color:${panel.id}`,
    "Cor do painel",
    selectLabel({
      id: "preset",
      label: "Cor predefinida",
      description: "Cor da barra lateral do painel.",
      options: Object.entries(COLOR_PRESETS).map(([value, c]) => ({
        label: c.label,
        value,
        default: value === (current ?? (panel.color == null ? "none" : null)),
      })),
    }),
    textLabel({
      id: "hex",
      label: "Cor personalizada (opcional)",
      description: "Se preencher, vale no lugar da predefinida.",
      max: 7,
      value: current ? null : colorToHex(panel.color),
      placeholder: "#00c853",
    })
  );
}

// ---------- imagens: upload + manter/remover + links ----------
// current = [{ label, description }] das imagens atuais (vazio = sem select)

function buildImagesModal({ customId, title, current = [] }) {
  const labels = [];

  if (current.length) {
    labels.push(
      selectLabel({
        id: "keep",
        label: "Imagens atuais",
        description: "Marcadas = mantidas. Desmarque para remover.",
        min: 0,
        max: Math.min(current.length, 25),
        required: false,
        options: current.slice(0, 25).map((item, index) => ({
          label: clip(item.label, 100),
          description: clip(item.description, 100),
          value: String(index),
          default: true,
        })),
      })
    );
  }

  const upload = new FileUploadBuilder()
    .setCustomId("upload")
    .setMinValues(0)
    .setMaxValues(MAX_IMAGES)
    .setRequired(false);

  labels.push(
    new LabelBuilder()
      .setLabel("Enviar imagens")
      .setDescription(`Até ${MAX_IMAGES} no total (png, jpg, gif ou webp, máx. 4 MB cada).`)
      .setFileUploadComponent(upload)
  );

  labels.push(
    textLabel({
      id: "links",
      label: "Links de imagens (opcional)",
      description: "Um link por linha. Somam com as imagens acima.",
      style: TextInputStyle.Paragraph,
      max: 1500,
      placeholder: "https://exemplo.com/imagem.png",
    })
  );

  return modal(customId, title, ...labels);
}

// ---------- imagem de canto: 1 arquivo ou 1 link ----------

function buildThumbModal({ customId, title, hasCurrent = false }) {
  const upload = new FileUploadBuilder().setCustomId("upload").setMinValues(0).setMaxValues(1).setRequired(false);

  return modal(
    customId,
    title,
    new LabelBuilder()
      .setLabel("Enviar imagem")
      .setDescription("png, jpg, gif ou webp, máx. 4 MB.")
      .setFileUploadComponent(upload),
    textLabel({
      id: "link",
      label: "Link da imagem (opcional)",
      description: hasCurrent
        ? "Vale no lugar do arquivo. Se não preencher nada, a imagem atual continua."
        : "Use se não for enviar um arquivo.",
      max: 500,
      placeholder: "https://exemplo.com/imagem.png",
    })
  );
}

// ---------- abertura ----------
// Tipo de abertura (select/botão): virou um select embutido direto no painel (ui/ticketConfig.js),
// sem modal — ver buildSecAbertura.

function buildButtonModal(panel) {
  return modal(
    `tcfg_modal_m_btn:${panel.id}`,
    "Botão de abertura",
    textLabel({
      id: "label",
      label: "Texto do botão",
      max: 80,
      required: true,
      value: panel.buttonLabel,
      placeholder: DEFAULTS.buttonLabel,
    }),
    selectLabel({
      id: "style",
      label: "Cor do botão",
      options: Object.entries(BUTTON_STYLES).map(([value, label]) => ({
        label,
        value,
        default: value === panel.buttonStyle,
      })),
    })
  );
}

function buildPlaceholderModal(panel) {
  return modal(
    `tcfg_modal_m_ph:${panel.id}`,
    "Texto do select menu",
    textLabel({
      id: "placeholder",
      label: "Texto do select menu",
      description: "Deixe vazio para usar o padrão (ou marque abaixo para ficar sem texto).",
      max: 100,
      value: panel.placeholder === DEFAULTS.placeholder ? null : panel.placeholder,
      placeholder: DEFAULTS.placeholder,
    }),
    blankSelect([{ id: "placeholder", label: "Texto do select menu", blank: panel.placeholder === "" }])
  );
}

// ---------- ticket interno ----------

function buildInternalTextModal(panel) {
  return modal(
    `tcfg_modal_i_text:${panel.id}`,
    "Textos do ticket interno",
    textLabel({
      id: "heading",
      label: "Título",
      description: "Deixe vazio para usar o padrão. Variáveis: {username} {user} {option} {server} {number}",
      max: 100,
      value: panel.internalHeading === DEFAULTS.internalHeading ? null : panel.internalHeading,
      placeholder: DEFAULTS.internalHeading,
    }),
    textLabel({
      id: "message",
      label: "Mensagem dentro do ticket",
      description: "Deixe vazio para usar o padrão.",
      style: TextInputStyle.Paragraph,
      max: 1000,
      value: panel.internalMessage === DEFAULTS.internalMessage ? null : panel.internalMessage,
      placeholder: DEFAULTS.internalMessage,
    }),
    textLabel({
      id: "thread",
      label: "Nome do tópico",
      description: "Variáveis: {username} {number} {option} {server}",
      max: 100,
      value: panel.threadName === DEFAULTS.threadName ? null : panel.threadName,
      placeholder: DEFAULTS.threadName,
    }),
    blankSelect([
      { id: "heading", label: "Título", blank: panel.internalHeading === "" },
      { id: "message", label: "Mensagem dentro do ticket", blank: panel.internalMessage === "" },
    ])
  );
}

// Mensagem enviada quando o ticket é assumido. {tempo_atual} só funciona aqui.
function buildClaimedTextModal(panel) {
  return modal(
    `tcfg_modal_c_text:${panel.id}`,
    "Mensagem de ticket assumido",
    textLabel({
      id: "message",
      label: "Mensagem",
      description: "Vazio = padrão. Variáveis: {staff} {user} {server} {tempo_atual}",
      style: TextInputStyle.Paragraph,
      max: 1000,
      value: panel.claimedMessage === DEFAULTS.claimedMessage ? null : panel.claimedMessage,
      placeholder: DEFAULTS.claimedMessage,
    }),
    textLabel({
      id: "footer",
      label: "Rodapé",
      description: "Vazio = padrão. Ex: -# assumiu em: {tempo_atual}",
      style: TextInputStyle.Paragraph,
      max: 300,
      value: panel.claimedFooter === DEFAULTS.claimedFooter ? null : panel.claimedFooter,
      placeholder: DEFAULTS.claimedFooter,
    }),
    blankSelect([
      { id: "message", label: "Mensagem", blank: panel.claimedMessage === "" },
      { id: "footer", label: "Rodapé", blank: panel.claimedFooter === "" },
    ])
  );
}

// Título da opção dentro do ticket (o texto grande, ex: SUPORTE). Texto livre.
function buildOptionTitleModal(panel, option) {
  return modal(
    `tcfg_modal_i_opttitle:${panel.id}:${option.key}`,
    "Título da opção no ticket",
    textLabel({
      id: "title",
      label: `Título (${option.label})`.slice(0, 45),
      description: "Texto livre. Vazio = nome em maiúsculas. - (traço) = sem título.",
      style: TextInputStyle.Paragraph,
      max: 300,
      value: option.title === "" ? "-" : option.title,
      placeholder: "Ex: SUPORTE ou **SUPORTE** ou # SUPORTE",
    })
  );
}

// Arquivamento automático: virou um select embutido direto no painel (ui/ticketConfig.js),
// sem modal — ver buildSecInterno.

// ---------- cor genérica (ticket, assumido, limite, confirmação de exclusão) ----------

const COLOR_FIELD_TITLES = {
  internalColor: "Cor do ticket",
  claimedColor: "Cor ao assumir",
  limitColor: "Cor do limite atingido",
  closeConfirmColor: "Cor da confirmação de exclusão",
  ...STAFF_COLOR_TITLES,
};

// ---------- Painel staff: textos de um grupo (cada grupo cabe em um modal) ----------

function buildStaffGroupModal(panel, groupId) {
  const group = STAFF_GROUPS[groupId];
  return modal(
    `tcfg_modal_sp:${panel.id}:${groupId}`,
    clip(group.modal, 45),
    ...group.fields.map((key) => {
      const spec = STAFF_FIELDS[key];
      const current = panel.staff[key];
      return textLabel({
        id: key,
        label: spec.label,
        description: spec.desc,
        style: spec.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short,
        max: spec.max,
        // Padrão não é preenchido (campo vazio = padrão). Sem texto de propósito aparece como "-".
        value: current === spec.def ? null : current === "" && !spec.emoji ? "-" : current,
        placeholder: spec.def || undefined,
      });
    })
  );
}

function buildFieldColorModal(panel, fieldKey) {
  const color = panel[fieldKey];
  const current = Object.entries(COLOR_PRESETS).find(([, c]) => c.value === color)?.[0];
  return modal(
    `tcfg_modal_color:${panel.id}:${fieldKey}`,
    COLOR_FIELD_TITLES[fieldKey] || "Cor",
    selectLabel({
      id: "preset",
      label: "Cor predefinida",
      description: "Cor da barra lateral.",
      options: Object.entries(COLOR_PRESETS).map(([value, c]) => ({
        label: c.label,
        value,
        default: value === (current ?? (color == null ? "none" : null)),
      })),
    }),
    textLabel({
      id: "hex",
      label: "Cor personalizada (opcional)",
      description: "Se preencher, vale no lugar da predefinida.",
      max: 7,
      value: current ? null : colorToHex(color),
      placeholder: "#00c853",
    })
  );
}

// ---------- confirmação de exclusão ----------

function buildCloseConfirmTextModal(panel) {
  return modal(
    `tcfg_modal_cc_text:${panel.id}`,
    "Confirmação de exclusão",
    textLabel({
      id: "title",
      label: "Título",
      description: "Deixe vazio para usar o padrão.",
      max: 100,
      value: panel.closeConfirmTitle === DEFAULTS.closeConfirmTitle ? null : panel.closeConfirmTitle,
      placeholder: DEFAULTS.closeConfirmTitle,
    }),
    textLabel({
      id: "message",
      label: "Mensagem",
      description: "Deixe vazio para usar o padrão.",
      style: TextInputStyle.Paragraph,
      max: 300,
      value: panel.closeConfirmMessage === DEFAULTS.closeConfirmMessage ? null : panel.closeConfirmMessage,
      placeholder: DEFAULTS.closeConfirmMessage,
    }),
    textLabel({
      id: "button",
      label: "Texto do botão",
      description: "Deixe vazio para usar o padrão.",
      max: 80,
      value:
        panel.closeConfirmButtonLabel === DEFAULTS.closeConfirmButtonLabel
          ? null
          : panel.closeConfirmButtonLabel,
      placeholder: DEFAULTS.closeConfirmButtonLabel,
    }),
    blankSelect([
      { id: "title", label: "Título", blank: panel.closeConfirmTitle === "" },
      { id: "message", label: "Mensagem", blank: panel.closeConfirmMessage === "" },
    ])
  );
}

// ---------- limite atingido ----------

function buildLimitTextModal(panel) {
  return modal(
    `tcfg_modal_lim_text:${panel.id}`,
    "Limite atingido",
    textLabel({
      id: "title",
      label: "Título",
      description: "Deixe vazio para usar o padrão.",
      max: 100,
      value: panel.limitTitle === DEFAULTS.limitTitle ? null : panel.limitTitle,
      placeholder: DEFAULTS.limitTitle,
    }),
    textLabel({
      id: "message",
      label: "Mensagem",
      description: "Deixe vazio para usar o padrão. Variável: {max}",
      style: TextInputStyle.Paragraph,
      max: 300,
      value: panel.limitMessage === DEFAULTS.limitMessage ? null : panel.limitMessage,
      placeholder: DEFAULTS.limitMessage,
    }),
    blankSelect([
      { id: "title", label: "Título", blank: panel.limitTitle === "" },
      { id: "message", label: "Mensagem", blank: panel.limitMessage === "" },
    ])
  );
}

// ---------- mensagem de sucesso ----------

function buildSuccessTextModal(panel) {
  return modal(
    `tcfg_modal_su_text:${panel.id}`,
    "Textos da confirmação",
    textLabel({
      id: "title",
      label: "Título",
      description: "Deixe vazio para usar o padrão.",
      max: 100,
      value: panel.successTitle === DEFAULTS.successTitle ? null : panel.successTitle,
      placeholder: DEFAULTS.successTitle,
    }),
    textLabel({
      id: "message",
      label: "Mensagem",
      description:
        "Deixe vazio para usar o padrão. Variáveis: {username} {user} {option} {server} {number} {panel}",
      style: TextInputStyle.Paragraph,
      max: 300,
      value: panel.successMessage === DEFAULTS.successMessage ? null : panel.successMessage,
      placeholder: DEFAULTS.successMessage,
    }),
    blankSelect([
      { id: "title", label: "Título", blank: panel.successTitle === "" },
      { id: "message", label: "Mensagem", blank: panel.successMessage === "" },
    ])
  );
}

function buildSuccessButtonModal(panel) {
  return modal(
    `tcfg_modal_su_btn:${panel.id}`,
    "Botão da confirmação",
    textLabel({
      id: "label",
      label: "Texto do botão",
      description: "Deixe vazio para usar o padrão.",
      max: 80,
      value: panel.successButtonLabel === DEFAULTS.successButtonLabel ? null : panel.successButtonLabel,
      placeholder: DEFAULTS.successButtonLabel,
    })
  );
}

// ---------- botões Assumir / Finalizar (dentro do ticket) ----------

// which = "claim" (Assumir) | "close" (Finalizar)
function buildTicketActionModal(panel, which) {
  const isClaim = which === "claim";
  const labelField = (id, title, key) =>
    textLabel({
      id,
      label: title,
      description: "Deixe vazio para usar o padrão.",
      max: 80,
      value: panel[key] === DEFAULTS[key] ? null : panel[key],
      placeholder: DEFAULTS[key],
    });

  return modal(
    `tcfg_modal_tb:${panel.id}:${which}`,
    isClaim ? "Botão de assumir" : "Botão de finalizar",
    labelField("label", "Texto do botão", isClaim ? "claimButtonLabel" : "closeButtonLabel"),
    ...(isClaim ? [labelField("claimed", "Texto depois de assumido", "claimedButtonLabel")] : []),
    textLabel({
      id: "emoji",
      label: "Emoji (opcional)",
      description: "Unicode (😀) ou <:nome:id>. Vazio = sem emoji.",
      max: 60,
      value: isClaim ? panel.claimButtonEmoji : panel.closeButtonEmoji,
      placeholder: "Ex: 🎫 ou <:ticket:123456789012345678>",
    }),
    selectLabel({
      id: "style",
      label: "Cor do botão",
      options: Object.entries(BUTTON_STYLES).map(([value, label]) => ({
        label,
        value,
        default: value === (isClaim ? panel.claimButtonStyle : panel.closeButtonStyle),
      })),
    })
  );
}

// ---------- regras ----------

function buildLimitModal(panel) {
  return modal(
    `tcfg_modal_g_limit:${panel.id}`,
    "Limite de tickets por pessoa",
    textLabel({
      id: "limit",
      label: "Tickets abertos ao mesmo tempo",
      description: "Use 0 para não limitar. Máximo: 10.",
      max: 2,
      required: true,
      value: String(panel.maxPerUser),
      placeholder: "1",
    })
  );
}

// ---------- opções do menu (com select de posição) ----------
// simple = modo botão (sem descrição nem posição)

function buildOptionModal({ customId, title, option = {}, options = [], position = 0, simple = false }) {
  const labels = [
    textLabel({
      id: "label",
      label: simple ? "Nome do ticket" : "Nome da opção",
      max: 100,
      required: true,
      value: option.label,
      placeholder: "Ex: Suporte",
    }),
  ];

  if (!simple) {
    labels.push(
      textLabel({
        id: "description",
        label: "Descrição no menu (opcional)",
        max: 100,
        value: option.description,
        placeholder: "Ex: Tire dúvidas ou peça ajuda da equipe",
      })
    );
  }

  labels.push(
    textLabel({
      id: "title",
      label: "Título no ticket",
      description: "Vazio = nome em maiúsculas. Digite - (traço) para ficar sem título.",
      max: 100,
      value: option.title === "" ? "-" : option.title,
      placeholder: "Ex: SUPORTE",
    }),
    textLabel({
      id: "message",
      label: "Mensagem própria no ticket (opcional)",
      description: "Vazio = mensagem padrão do ticket. Digite - (traço) para ficar sem mensagem.",
      style: TextInputStyle.Paragraph,
      max: 1000,
      value: option.message === "" ? "-" : option.message,
    })
  );

  if (!simple) {
    const isEdit = Boolean(option.key);
    const total = isEdit ? options.length : options.length + 1;
    const positions = Array.from({ length: Math.max(1, Math.min(total, 25)) }, (_, i) => {
      const occupant = options[i];
      let description = "Última posição";
      if (occupant) description = occupant.key === option.key ? "Posição atual" : `Hoje: ${occupant.label}`;
      return {
        label: `Posição ${i + 1}`,
        description: clip(description, 100),
        value: String(i),
        default: i === position,
      };
    });

    labels.push(
      selectLabel({
        id: "position",
        label: "Posição no menu",
        description: "Onde esta opção aparece na lista do painel.",
        options: positions,
      })
    );
  }

  return modal(customId, title, ...labels);
}

// ---------- emoji da opção do select ----------

const EMOJI_SELECTS = 4; // o modal aceita 5 campos: o texto + até 4 selects de 25 emojis
const EMOJI_PER_SELECT = 25;

// Emojis do servidor que o bot pode usar, em ordem alfabética
function guildEmojis(guild) {
  return [...(guild?.emojis?.cache?.values() ?? [])]
    .filter((e) => e.available !== false)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }));
}

// Select(s) com os emojis do servidor + campo de texto (unicode ou <:nome:id>).
// Os selects têm o id "emoji_s1", "emoji_s2"... e o valor de cada opção já é o <:nome:id>.
function buildOptionEmojiModal(panel, option, guild) {
  const all = guildEmojis(guild);
  const shown = all.slice(0, EMOJI_SELECTS * EMOJI_PER_SELECT);

  const labels = [];
  for (let i = 0; i * EMOJI_PER_SELECT < shown.length; i += 1) {
    const chunk = shown.slice(i * EMOJI_PER_SELECT, (i + 1) * EMOJI_PER_SELECT);
    const from = i * EMOJI_PER_SELECT + 1;
    labels.push(
      selectLabel({
        id: `emoji_s${i + 1}`,
        label: shown.length > EMOJI_PER_SELECT ? `Emojis do servidor (${from}-${from + chunk.length - 1})` : "Emojis do servidor",
        description: "Opcional. Escolha um emoji da lista.",
        min: 0,
        max: 1,
        required: false,
        placeholder: "Escolha um emoji",
        options: chunk.map((e) => ({
          label: e.name.slice(0, 100),
          value: `<${e.animated ? "a" : ""}:${e.name}:${e.id}>`,
          emoji: { id: e.id, name: e.name, animated: Boolean(e.animated) },
        })),
      })
    );
  }

  let help = "Unicode (😀) ou <:nome:id>. Vazio = sem emoji.";
  if (!all.length) help = "Unicode (😀) ou <:nome:id> de um emoji do servidor. Vazio = sem emoji.";
  if (all.length > shown.length) help = `Lista mostra ${shown.length} de ${all.length}. Os outros: <:nome:id>. Vazio = sem emoji.`;
  labels.push(
    textLabel({
      id: "emoji",
      label: `Emoji (${option.label})`.slice(0, 45),
      description: help,
      max: 60,
      value: option.emoji,
      placeholder: "Ex: 🎫 ou <:ticket:123456789012345678>",
    })
  );

  return modal(`tcfg_modal_o_emoji:${panel.id}:${option.key}`, "Emoji da opção", ...labels);
}

// Remover várias opções: virou um select múltiplo embutido direto no painel
// (ui/ticketConfig.js, buildSecOpcoesRemover), sem modal.

// ---------- pergunta ao abrir o ticket (usada pelo painel público) ----------

function buildReasonModal(panelId, optionKey) {
  return modal(
    `ticket_reason:${panelId}:${optionKey}`,
    "Abrir ticket",
    textLabel({
      id: "reason",
      label: "Qual o motivo do ticket?",
      description: "Isso ajuda a equipe a atender você mais rápido.",
      style: TextInputStyle.Paragraph,
      max: 500,
      required: true,
      placeholder: "Descreva o que você precisa",
    })
  );
}

function buildHoursModal(panel) {
  const h = panel.hours;
  const options = [
    ["on", "Ativar horário de atendimento", h.on],
    ["block", "Bloquear abertura fora do horário", h.block],
    ["noSat", "Fechado aos sábados", h.noSat],
    ["noSun", "Fechado aos domingos", h.noSun],
  ];
  return modal(
    `tcfg_modal_hours:${panel.id}`,
    "Horário de atendimento",
    textLabel({ id: "start", label: "Início", description: "Formato HH:MM.", max: 5, required: true, value: h.start }),
    textLabel({ id: "end", label: "Fim", description: "Pode atravessar a madrugada.", max: 5, required: true, value: h.end }),
    textLabel({ id: "tz", label: "Fuso horário", max: 50, required: true, value: h.tz }),
    new LabelBuilder()
      .setLabel("Opções")
      .setCheckboxGroupComponent(
        new CheckboxGroupBuilder()
          .setCustomId("opts")
          .setRequired(false)
          .setMinValues(0)
          .setMaxValues(options.length)
          .addOptions(options.map(([value, label, on]) => ({ value, label, default: Boolean(on) })))
      )
  );
}

function buildOffTextModal(panel) {
  return modal(
    `tcfg_modal_off_text:${panel.id}`,
    "Fora do horário",
    textLabel({ id: "title", label: "Título", max: 100, value: panel.offTitle }),
    textLabel({ id: "message", label: "Mensagem", description: "Use {inicio} e {fim}.", style: TextInputStyle.Paragraph, max: 1000, value: panel.offMessage })
  );
}

module.exports = {
  buildHoursModal,
  buildOffTextModal,
  buildNewPanelModal,
  buildRenameModal,
  buildAppearanceTextModal,
  buildColorModal,
  buildImagesModal,
  buildThumbModal,
  buildButtonModal,
  buildPlaceholderModal,
  buildInternalTextModal,
  buildClaimedTextModal,
  buildFieldColorModal,
  buildStaffGroupModal,
  buildCloseConfirmTextModal,
  buildLimitTextModal,
  buildSuccessTextModal,
  buildSuccessButtonModal,
  buildTicketActionModal,
  buildOptionTitleModal,
  buildLimitModal,
  buildOptionModal,
  buildOptionEmojiModal,
  buildReasonModal,
};
