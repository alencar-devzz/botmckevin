const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelType,
  TextInputStyle,
  PermissionFlagsBits,
} = require("discord.js");
const { stateBtn } = require("./stateBtn");
const { addBackButton } = require("./backButton");
const { group, addSetting, addSpreadRows, stateTag } = require("./quickRows");
const { textLabel, selectLabel, modal } = require("./modalHelpers");
const { SECTIONS, DEFAULT_TEXTS, STYLE_LABELS } = require("../utils/callHubDefaults");
const { GROUPS, MESSAGES, DEFAULT_MESSAGES } = require("../utils/callHubMessages");
const { partSelectMenu, partHead, buildEditorHub, textBox, thumbBox, addColorPick, addPartNav, addAction, addFormatSelect, backRow: kitBackRow } = require("./msgEditorKit");
const { COLORS } = require("../utils/msgBuilder/store");

// Painéis do menu: Comunidade e interação → Gerenciador de calls

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const clip = (value, max) => String(value ?? "").slice(0, max);
const btn = (id, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(clip(label, 80)).setStyle(style);
const yesNo = (value) => (value ? "Sim" : "Não");
const row = (...components) => new ActionRowBuilder().addComponents(...components);

const mentionRoles = (guild, list) => {
  const valid = list.filter((id) => guild.roles.cache.has(id));
  return valid.length ? valid.map((id) => `<@&${id}>`).join(" ") : "`Nenhum`";
};

const NEEDED_PERMS = [
  ["ManageChannels", "Gerenciar Canais"],
  ["ManageRoles", "Gerenciar Cargos"],
  ["MoveMembers", "Mover Membros"],
  ["ViewChannel", "Ver Canais"],
  ["Connect", "Conectar"],
];

function missingPerms(guild) {
  const perms = guild.members.me?.permissions;
  if (!perms) return [];
  return NEEDED_PERMS.filter(([flag]) => !perms.has(PermissionFlagsBits[flag])).map(([, label]) => label);
}

function thumbLabel(value) {
  if (!value) return "ícone do servidor";
  if (value === "none") return "nenhuma";
  return "link personalizado";
}

// ---------- Painel principal ----------

function buildCallHubHome(guild, cfg, prefix) {
  const ignored = cfg.ignoredChannels.filter((id) => guild.channels.cache.has(id));
  const missing = missingPerms(guild);

  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Gerenciador de calls"),
    text("-# Quem estiver em qualquer call de voz do servidor gerencia ela pelo painel. Quem não estiver em uma call recebe um aviso só para ele."),
    text(`-# Sistema: **${cfg.enabled ? "ativado" : "desativado"}**`)
  );

  const status = new ContainerBuilder().addTextDisplayComponents(
    text("**Situação atual**"),
    text(
      [
        "**Funciona em:** qualquer call de voz do servidor, menos as ignoradas",
        `**Calls ignoradas:** ${ignored.length ? ignored.map((id) => `<#${id}>`).join(" ") : "`Nenhuma`"}`,
        `**Quem pode usar:** ${cfg.allowedRoles.length ? mentionRoles(guild, cfg.allowedRoles) : "todos"} · **Bloqueados:** ${mentionRoles(guild, cfg.blockedRoles)}`,
        `**Comando do painel fixo:** \`${prefix}painel\` · **Moderação (envia o painel fixo):** ${mentionRoles(guild, cfg.staffRoles)}`,
        `**Automático:** painel automático ${yesNo(cfg.autoPanel)} · apagar painel ao esvaziar ${yesNo(cfg.autoPanelClean)} · restaurar call ao esvaziar ${yesNo(cfg.resetOnEmpty)}`,
        missing.length ? `**Permissões que faltam ao bot:** ${missing.join(", ")}` : "**Permissões do bot:** tudo certo",
      ].join("\n")
    )
  );

  const ignoredSelect = new ChannelSelectMenuBuilder()
    .setCustomId("chcfg_ignored")
    .setPlaceholder("Calls onde o painel não funciona (opcional)")
    .setChannelTypes(ChannelType.GuildVoice)
    .setMinValues(0)
    .setMaxValues(25);
  if (ignored.length) ignoredSelect.setDefaultChannels(...ignored.slice(0, 25));

  const ignoredBox = group("Calls ignoradas", "O painel não funciona nas calls escolhidas. Deixe vazio para valer em todas.");
  ignoredBox.addActionRowComponents(row(ignoredSelect));

  const controls = group("Ajustes rápidos", "Os controles principais do painel, cada um na sua linha.");
  addSetting(controls, "Painel de calls", `Agora: ${stateTag(cfg.enabled)}. Liga ou desliga o painel em todas as calls.`, btn("chcfg_toggle", cfg.enabled ? "Desativar" : "Ativar", cfg.enabled ? ButtonStyle.Danger : ButtonStyle.Success));
  addSetting(controls, "Quem pode usar", "Cargos liberados, bloqueados e da moderação.", btn("chcfg_page:access", "Abrir"));
  addSetting(controls, "Painel da call", "Visual e mensagens do painel que aparece na call.", btn("chcfg_page:look", "Abrir"));
  addSetting(controls, "Comportamento", "Painel automático, limpeza e restauração ao esvaziar.", btn("chcfg_page:behavior", "Abrir"));
  addSetting(controls, "Restaurar tudo", "Volta todas as configurações do painel para o padrão.", btn("chcfg_reset", "Restaurar", ButtonStyle.Danger));
  addBackButton(controls, "back_comunidade");

  return [header, status, ignoredBox, controls];
}

// ---------- Cargos e acesso ----------

function roleSelect(id, placeholder, list, guild) {
  const valid = list.filter((roleId) => guild.roles.cache.has(roleId)).slice(0, 25);
  const menu = new RoleSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25);
  if (valid.length) menu.setDefaultRoles(...valid);
  return row(menu);
}

function buildCallHubAccess(guild, cfg) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Quem pode usar"),
    text("-# Quais cargos usam o painel de gerenciamento e quais fazem parte da moderação das calls.")
  );

  const body = new ContainerBuilder()
    .addTextDisplayComponents(
      text("**Quem pode usar o painel**"),
      text("-# Vazio = todos que estiverem em uma call podem. Se escolher cargos, só eles usam. Os bloqueados nunca usam.")
    )
    .addActionRowComponents(roleSelect("chcfg_allowed", "Cargos que podem usar o painel", cfg.allowedRoles, guild))
    .addActionRowComponents(roleSelect("chcfg_blocked", "Cargos que NÃO podem usar o painel", cfg.blockedRoles, guild))
    .addTextDisplayComponents(
      text("**Moderação**"),
      text("-# Esses cargos (e quem tem Administrador) podem enviar o painel fixo com o comando do painel. Os botões do painel valem para quem estiver na call.")
    )
    .addActionRowComponents(roleSelect("chcfg_staff", "Cargos da moderação", cfg.staffRoles, guild));
  body.addSeparatorComponents(new SeparatorBuilder());
  body.addActionRowComponents(row(btn("chcfg_home", "Voltar")));

  return [header, body];
}

// ---------- Aparência do painel ----------

// ---------- Painel da call: editor no padrão do /mensagem ----------
// Telas: home (Editor) · text · media · look · btns · msgs. IDs: chcfg_go:<parte>, chcfg_part (select).

const CALL_PARTS = ["text", "media", "look", "btns", "msgs"];
const callGo = (part) => `chcfg_go:${part}`;
const cleanTitle = (value, fallback) => clip(value, 100).replace(/[*_`#>|~]|-#/g, "").trim() || fallback;
const colorHex = (cfg) => (cfg.color === null ? null : `#${cfg.color.toString(16).padStart(6, "0")}`);
const colorTitle = (cfg) => {
  if (cfg.color === null) return "sem cor";
  const found = Object.values(COLORS).find((c) => c.value === cfg.color);
  return found ? found.label.toLowerCase() : colorHex(cfg);
};
const editedMsg = (cfg, key) => cfg.msgs[key] !== DEFAULT_MESSAGES[key];

function buildCallHubLook(guild, cfg, prefix, part = "home") {
  const view = CALL_PARTS.includes(part) ? part : "home";
  const total = Object.keys(MESSAGES).length;
  const changed = Object.keys(MESSAGES).filter((k) => editedMsg(cfg, k)).length;
  const hasThumb = cfg.thumbnail !== "none";

  if (view === "home") {
    return buildEditorHub({
      select: partSelectMenu("chcfg_part", CALL_PARTS, "home", { placeholder: "Escolha o que configurar", resumeValue: "home" }),
      name: "Painel da call",
      trail: ["Gerenciador de calls", "Painel da call"],
      layout: "Container",
      color: colorTitle(cfg),
      image: hasThumb,
      items: [
        { part: "text", sub: "Título, descrição, rodapé e seções", id: callGo("text") },
        { part: "media", sub: `Miniatura: ${thumbLabel(cfg.thumbnail)}`, id: callGo("media") },
        { part: "look", sub: `Cor: ${colorTitle(cfg)} · legenda ${cfg.legend ? "ligada" : "desligada"} · divisórias ${cfg.dividers ? "ligadas" : "desligadas"}`, id: callGo("look") },
        { part: "btns", sub: `${cfg.mode === "select" ? "Select menu" : "Botões"} · nome, descrição, cor e visibilidade`, id: callGo("btns") },
        { part: "msgs", sub: `${changed} de ${total} mensagens editadas`, id: callGo("msgs") },
      ],
      previewId: "chcfg_preview",
      backId: "chcfg_home",
      previewHint: `Confira o painel antes de enviar. Para fixar um painel em um canal use ${prefix}painel.`,
    });
  }

  const head = partHead(view, "Painel da call", partSelectMenu("chcfg_part", CALL_PARTS, view, { resumeValue: "home" }));
  const nav = (container, info) =>
    addPartNav(container, { order: CALL_PARTS, current: view, goId: callGo, previewId: "chcfg_preview", info });
  const out = [head];

  if (view === "text") {
    const body = [cfg.texts.title, cfg.texts.desc].filter((x) => x && String(x).trim()).join("\n");
    out.push(
      textBox({
        body,
        info: [
          `Rodapé: ${clip(cfg.texts.footer, 80) || "nenhum"}`,
          "Aceita formatação livre: # título, > citação, -# pequeno, **negrito**.",
        ],
        editId: "chcfg_edit:text",
        clearId: "chcfg_clear:text",
        clearLabel: "Restaurar texto",
      })
    );
    const sections = new ContainerBuilder().addTextDisplayComponents(text("### Seções do painel\n-# Título e descrição de cada seção."));
    for (const section of SECTIONS) {
      addAction(sections, {
        title: cleanTitle(cfg.texts[section.titleKey], section.id),
        desc: "Editar título e descrição da seção",
        id: `chcfg_edit:${section.id}`,
        emoji: "pencil",
      });
    }
    out.push(nav(sections));
  } else if (view === "media") {
    out.push(
      nav(
        thumbBox({
          source: cfg.thumbnail ? cfg.thumbnail : null,
          tagText: `\`${thumbLabel(cfg.thumbnail)}\``,
          notes: ["Fica ao lado do título do painel.", "Vazio usa o ícone do servidor. Também aceita nenhuma ou um link de imagem."],
          setId: "chcfg_edit:thumb",
          delId: "chcfg_clear:thumb",
        })
      )
    );
  } else if (view === "look") {
    const c = new ContainerBuilder();
    addColorPick(c, {
      selectId: "chcfg_color",
      options: [
        { label: "Sem cor", value: "none", default: cfg.color === null },
        ...Object.entries(COLORS).map(([value, col]) => ({ label: col.label, value, default: cfg.color === col.value })),
      ],
      label: colorTitle(cfg),
      hint: "Aparece na lateral do painel.",
      hexId: "chcfg_edit:color",
      hex: colorHex(cfg),
    });
    c.addSeparatorComponents(new SeparatorBuilder());
    addAction(c, { title: `Legenda dos botões  ·  ${cfg.legend ? "ligada" : "desligada"}`, desc: "Texto explicativo embaixo dos botões.", id: "chcfg_ui:legend", emoji: cfg.legend ? "on" : "off" });
    addAction(c, { title: `Divisórias  ·  ${cfg.dividers ? "ligadas" : "desligadas"}`, desc: "Linhas entre as seções do painel.", id: "chcfg_ui:dividers", emoji: cfg.dividers ? "on" : "off" });
    addAction(c, { title: "Restaurar aparência", desc: "Volta textos, botões, cor e miniatura ao padrão.", id: "chcfg_reset_ui", emoji: "reload", style: ButtonStyle.Danger });
    out.push(nav(c));
  } else if (view === "btns") {
    const c = new ContainerBuilder();
    addFormatSelect(c, {
      customId: "chcfg_format",
      current: cfg.mode === "select" ? "select" : "buttons",
      options: [
        { value: "buttons", label: "Botões", desc: "Botões soltos no painel" },
        { value: "select", label: "Select menu", desc: "Um menu com todas as ações" },
      ],
      hint: "Escolha como as ações aparecem no painel da call.",
    });
    const menu = new StringSelectMenuBuilder()
      .setCustomId("chcfg_btn")
      .setPlaceholder("Escolha um botão para editar")
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(
        SECTIONS.flatMap((section) =>
          section.keys.map((key) => ({
            label: clip(cfg.texts[`b_${key}`], 100) || key,
            description: clip(`${cleanTitle(cfg.texts[section.titleKey], section.id)} · ${styleName(cfg, key)}${cfg.hidden.includes(key) ? " · escondido" : ""}`, 100),
            value: key,
          }))
        )
      );
    c.addSeparatorComponents(new SeparatorBuilder());
    c.addTextDisplayComponents(text("**Botões do painel**\n-# Nome, descrição, cor e se aparece."));
    c.addActionRowComponents(row(menu));
    addAction(c, { title: "Restaurar botões", desc: "Volta nomes, cores e visibilidade ao padrão.", id: "chcfg_buttons_reset", emoji: "reload", style: ButtonStyle.Danger });
    out.push(nav(c));
  } else {
    const c = new ContainerBuilder().addTextDisplayComponents(
      text(`### Mensagens e respostas\n-# Palavras entre chaves, como \`{pessoas}\`, são trocadas na hora de enviar. Vazio volta ao padrão. Editadas: **${changed}** de ${total}`)
    );
    for (const group of GROUPS) {
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`chcfg_msg:${group.id}`)
        .setPlaceholder(clip(group.placeholder, 100))
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions(
          group.items.map((item) => ({
            label: clip(`${editedMsg(cfg, item.key) ? "* " : ""}${item.label}`, 100),
            description: clip(oneLine(cfg.msgs[item.key]), 100) || "-",
            value: item.key,
          }))
        );
      c.addTextDisplayComponents(text(`**${group.title}**`)).addActionRowComponents(row(menu));
    }
    addAction(c, { title: "Restaurar mensagens", desc: "Volta todas as respostas ao texto padrão.", id: "chcfg_reset_msgs", emoji: "reload", style: ButtonStyle.Danger });
    out.push(nav(c));
  }

  out.push(kitBackRow("chcfg_go:home"));
  return out;
}

// ---------- Comportamento ----------

function buildCallHubBehavior(guild, cfg, log = {}) {
  const header = new ContainerBuilder().addTextDisplayComponents(
    text("### Comportamento da call"),
    text("-# O que o gerenciador faz sozinho quando alguém entra ou sai de uma call. Tudo é ajustável aqui, nada fica fixo no código.")
  );

  const logId = log.channelId && guild.channels.cache.has(log.channelId) ? log.channelId : null;
  const logChannel = logId ? `<#${logId}>` : "`Nenhum`";
  const secs = (n, none) => (n ? `\`${n}s\`` : none);

  const status = new ContainerBuilder().addTextDisplayComponents(
    text("**Situação atual**"),
    text(
      [
        `**Painel automático:** ${yesNo(cfg.autoPanel)} · envia o painel no chat da call quando a primeira pessoa entra`,
        `**Apagar o painel ao esvaziar:** ${yesNo(cfg.autoPanelClean)} · apaga o painel enviado automaticamente quando ninguém mais está na call`,
        `**Restaurar a call ao esvaziar:** ${yesNo(cfg.resetOnEmpty)} · volta ao padrão sozinha (pública, sem limite, sem acessos) só as calls mexidas pelo painel`,
        `**Tempo vazia antes de apagar/restaurar:** ${secs(cfg.emptyDelay, "`na hora`")}`,
        `**Intervalo entre ações:** ${secs(cfg.cooldown, "`nenhum`")} (moderação não espera)`,
        `**Pessoas por seleção:** \`${cfg.pickerMax}\` · **Proteger administradores:** ${yesNo(cfg.protectAdmins)}`,
        `**Registro das ações:** ${logChannel} · é o mesmo canal de Logs e registros → Painel de calls`,
      ].join("\n")
    )
  );

  const logSelect = new ChannelSelectMenuBuilder()
    .setCustomId("chcfg_logchannel")
    .setPlaceholder("Canal onde as ações do painel são registradas (opcional)")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(1);
  if (logId) logSelect.setDefaultChannels(logId);

  const controls = new ContainerBuilder()
    .addTextDisplayComponents(text("**Ajustes**"), text("-# Os botões ligam e desligam; \"Tempos e limites\" abre uma janela com os números."))
    .addActionRowComponents(
      row(
        stateBtn(btn("chcfg_flag:autoPanel", "Painel automático", cfg.autoPanel ? ButtonStyle.Success : ButtonStyle.Secondary), cfg.autoPanel),
        stateBtn(btn("chcfg_flag:clean", "Apagar painel ao esvaziar", cfg.autoPanelClean ? ButtonStyle.Success : ButtonStyle.Secondary), cfg.autoPanelClean)
      )
    )
    .addActionRowComponents(
      row(
        stateBtn(btn("chcfg_flag:resetEmpty", "Restaurar call ao esvaziar", cfg.resetOnEmpty ? ButtonStyle.Success : ButtonStyle.Secondary), cfg.resetOnEmpty),
        stateBtn(btn("chcfg_flag:protectAdmins", "Proteger administradores", cfg.protectAdmins ? ButtonStyle.Success : ButtonStyle.Secondary), cfg.protectAdmins)
      )
    )
    .addActionRowComponents(row(btn("chcfg_edit:limits", "Tempos e limites", ButtonStyle.Primary)))
    .addActionRowComponents(row(logSelect));
  controls.addSeparatorComponents(new SeparatorBuilder());
  controls.addActionRowComponents(
    row(btn("chcfg_home", "Voltar"), btn("chcfg_reset_behavior", "Restaurar comportamento", ButtonStyle.Danger))
  );

  return [header, status, controls];
}

// Janela com os números do comportamento: tempo vazia, intervalo entre ações e pessoas por seleção
function buildLimitsModal(cfg) {
  return modal(
    "chcfg_modal:limits",
    "Tempos e limites",
    textLabel({
      id: "delay",
      label: "Tempo vazia antes de apagar/restaurar",
      description: "Segundos de 0 a 3600. 0 = na hora. Vazio = 0.",
      max: 4,
      value: String(cfg.emptyDelay),
    }),
    textLabel({
      id: "cooldown",
      label: "Intervalo entre ações do painel",
      description: "Segundos de 0 a 300, por pessoa. 0 = sem intervalo. Vazio = 0.",
      max: 3,
      value: String(cfg.cooldown),
    }),
    textLabel({
      id: "picker",
      label: "Pessoas por seleção",
      description: "De 1 a 25 (adicionar, remover, desconectar, mover, blacklist). Vazio = 5.",
      max: 2,
      value: String(cfg.pickerMax),
    })
  );
}

// ---------- Botões ----------

const styleName = (cfg, key) => STYLE_LABELS[cfg.styles[key]] ?? "cinza";

const buildCallHubButtons = (guild, cfg) => buildCallHubLook(guild, cfg, "", "btns");

// Janela de um botão: nome, descrição, cor e visibilidade
function buildButtonModal(key, cfg) {
  const colorOptions = Object.entries(STYLE_LABELS).map(([value, label]) => ({
    label: label[0].toUpperCase() + label.slice(1),
    value,
    default: value === cfg.styles[key],
  }));
  const hidden = cfg.hidden.includes(key);
  return modal(
    `chcfg_modal:btn_${key}`,
    "Editar botão",
    textLabel({
      id: "name",
      label: "Nome do botão",
      description: "Texto que aparece no botão. Vazio = padrão.",
      max: 80,
      required: false,
      value: cfg.texts[`b_${key}`],
    }),
    textLabel({
      id: "desc",
      label: "Descrição",
      description: "Aparece na legenda e dentro do select menu. Vazio = padrão.",
      max: 150,
      required: false,
      value: cfg.texts[`d_${key}`],
    }),
    selectLabel({ id: "style", label: "Cor do botão", options: colorOptions, required: true }),
    selectLabel({
      id: "visible",
      label: "Aparece no painel?",
      options: [
        { label: "Mostrar", value: "show", default: !hidden },
        { label: "Esconder", value: "hide", default: hidden },
      ],
      required: true,
    })
  );
}

// ---------- Mensagens e respostas ----------

const oneLine = (value) => String(value).replace(/\s+/g, " ").trim();

const buildCallHubMessages = (guild, cfg) => buildCallHubLook(guild, cfg, "", "msgs");

function buildMessageModal(key, cfg) {
  const item = MESSAGES[key];
  const vars = item.vars.length ? item.vars.map((v) => `{${v}}`).join(" ") : "nenhuma";
  const m = modal(
    `chcfg_modal:msg_${key}`,
    "Editar mensagem",
    textLabel({
      id: "text",
      label: clip(item.label, 45),
      description: "Vazio = volta ao padrão.",
      style: PARAGRAPH,
      max: 1000,
      required: false,
      value: cfg.msgs[key],
    })
  );
  // Texto de apoio dentro da janela: variáveis aceitas e texto padrão
  if (typeof m.addTextDisplayComponents === "function") {
    m.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(clip(`**Variáveis:** ${vars}\n**Padrão:** ${DEFAULT_MESSAGES[key]}`, 900))
    );
  }
  return m;
}

// ---------- Modais ----------

const SHORT = TextInputStyle.Short;
const PARAGRAPH = TextInputStyle.Paragraph;

function buildMainModal(cfg) {
  const colorNow = cfg.color === null ? undefined : `#${cfg.color.toString(16).padStart(6, "0")}`;
  const footerNow = cfg.texts.footer === DEFAULT_TEXTS.footer ? undefined : cfg.texts.footer;
  return modal(
    "chcfg_modal:main",
    "Título e aparência",
    textLabel({ id: "title", label: "Título", description: "Formatação livre. Ex.: # Título grande. Vazio = padrão.", max: 200, value: cfg.texts.title }),
    textLabel({
      id: "desc",
      label: "Descrição",
      description: "Formatação livre. Ex.: > citação ou -# pequeno. Vazio = padrão.",
      style: PARAGRAPH,
      max: 1500,
      value: cfg.texts.desc,
    }),
    textLabel({
      id: "footer",
      label: "Rodapé",
      description: "Vazio = padrão. Escreva \"nenhum\" para tirar o rodapé.",
      style: PARAGRAPH,
      max: 300,
      value: footerNow,
    }),
    textLabel({ id: "color", label: "Cor do painel", description: "Ex.: #5865F2. Vazio = sem cor.", max: 7, value: colorNow }),
    textLabel({
      id: "thumbnail",
      label: "Miniatura",
      description: "Vazio = ícone do servidor. Ou: nenhuma, ou um link de imagem.",
      max: 300,
      value: cfg.thumbnail && cfg.thumbnail !== "none" ? cfg.thumbnail : undefined,
    })
  );
}

// Cada seção: título e descrição (os botões são editados na aba "Botões")
function buildSectionModal(sectionId, cfg) {
  const section = SECTIONS.find((s) => s.id === sectionId);
  return modal(
    `chcfg_modal:${sectionId}`,
    "Editar seção do painel",
    textLabel({
      id: "title",
      label: "Título da seção",
      description: "Formatação livre. Ex.: ## Título ou **NEGRITO**. Vazio = padrão.",
      max: 200,
      value: cfg.texts[section.titleKey],
    }),
    textLabel({
      id: "desc",
      label: "Descrição da seção (opcional)",
      description: "Aparece abaixo do título. Aceita formatação. Vazio = sem descrição.",
      style: PARAGRAPH,
      max: 1000,
      value: cfg.texts[section.descKey],
    })
  );
}

function buildTextModal(cfg) {
  const footerNow = cfg.texts.footer === DEFAULT_TEXTS.footer ? undefined : cfg.texts.footer;
  return modal(
    "chcfg_modal:text",
    "Título, descrição e rodapé",
    textLabel({ id: "title", label: "Título", description: "Formatação livre. Ex.: # Título grande. Vazio = padrão.", max: 200, value: cfg.texts.title }),
    textLabel({ id: "desc", label: "Descrição", description: "Formatação livre. Ex.: > citação ou -# pequeno. Vazio = padrão.", style: PARAGRAPH, max: 1500, value: cfg.texts.desc }),
    textLabel({ id: "footer", label: "Rodapé", description: "Vazio = padrão. Escreva \"nenhum\" para tirar o rodapé.", style: PARAGRAPH, max: 300, value: footerNow })
  );
}

function buildThumbModal(cfg) {
  return modal(
    "chcfg_modal:thumb",
    "Miniatura do painel",
    textLabel({
      id: "thumbnail",
      label: "Miniatura",
      description: "Vazio = ícone do servidor. Ou: nenhuma, ou um link de imagem.",
      max: 300,
      value: cfg.thumbnail && cfg.thumbnail !== "none" ? cfg.thumbnail : undefined,
    })
  );
}

function buildColorModal(cfg) {
  return modal(
    "chcfg_modal:color",
    "Cor sob medida",
    textLabel({ id: "color", label: "Cor da barra", description: "Ex.: #5865F2. Vazio = sem cor.", max: 7, value: colorHex(cfg) ?? undefined })
  );
}

module.exports = {
  buildTextModal,
  buildThumbModal,
  buildColorModal,
  buildCallHubHome,
  buildCallHubAccess,
  buildCallHubLook,
  buildCallHubBehavior,
  buildLimitsModal,
  buildMainModal,
  buildSectionModal,
  buildCallHubButtons,
  buildButtonModal,
  buildCallHubMessages,
  buildMessageModal,
};
