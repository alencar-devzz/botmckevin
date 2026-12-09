const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
} = require("discord.js");
const D = require("../utils/eventoMoedas/defaults");
const { getBlock } = require("../utils/eventoMoedas/store");
const { LAYOUTS, COLORS, colorLabel, isStored } = require("../utils/msgBuilder/store");
const { textLength } = require("../utils/msgBuilder/render");
const { addBackButton } = require("./backButton");
const { editorHeader: kitHeader, addEditorFooter, addFormatSelect, backRow } = require("./msgEditorKit");
const { group, addSetting, addSpreadRows, stateTag, tabsGroup } = require("./quickRows");
const { formatDuration } = require("../utils/eventoMoedas/time");

// Painéis do menu: Comunidade e interação → Evento de Moedas
// Mesmo visual dos outros sistemas do /menu (título com caminho, ajustes em caixas, Voltar fora da caixa).
// IDs: "em:<ação>". O editor das mensagens (estilo n!msg) usa "em:ed:<alvo>:<ação>", alvo = embed | win.

const text = (c) => new TextDisplayBuilder().setContent(String(c).slice(0, 3800));
const clip = (v, n) => { const s = String(v ?? ""); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const btn = (id, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(clip(label, 80)).setStyle(style).setDisabled(disabled);
const row = (...cs) => new ActionRowBuilder().addComponents(...cs);
const box = () => new ContainerBuilder();
const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const code = (v) => `\`${String(v ?? "—").replaceAll("`", "'")}\``;
const num = (n) => Number(n).toLocaleString("pt-BR");
const yesNo = (v) => (v ? "sim" : "não");
const onOff = (v) => (v ? "apaga" : "mantém");
const modeLabel = (mode) => (mode === "embed" ? "embed" : "componentes V2");

function formatMs(ms) {
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m}min`;
  return `${Math.round(m / 60)}h`;
}

// Cabeçalho + uma caixa com os componentes e o Voltar (usado pelas telas simples de escolha)
function simplePage(title, description, build, back = "em:home") {
  const header = box().addTextDisplayComponents(text(`### ${title}`), text(`-# ${description}`));
  const body = box();
  build(body);
  addBackButton(body, back);
  return [header, body];
}

// ---------- tela principal ----------

// tab: aba ativa das configurações (participacao | mensagens) — padrão: a 1ª
function homeView(config, guild, tab) {
  const on = Boolean(config.enabled);
  const channel = config.channelId && guild?.channels?.cache?.has(config.channelId) ? `<#${config.channelId}>` : "`Não definido`";

  const header = box().addTextDisplayComponents(
    text("### Evento de Moedas"),
    text("-# De tempos em tempos o bot solta um saco de moedas no canal. Quem digitar o comando durante a janela entra no sorteio e o bot anuncia o ganhador."),
    text(`-# Sistema: **${on ? "ativado" : "desativado"}**`)
  );

  const status = box().addTextDisplayComponents(
    text("**Situação atual**"),
    text(
      [
        `**Canal do evento:** ${channel}`,
        `**Texto para participar:** ${code(config.command)} · **Emoji de reação:** ${config.reactionEmoji || "🪙"}`,
        `**Intervalo entre eventos:** ${code(formatMs(config.intervalMs))} · **Janela para participar:** ${code(formatMs(config.windowMs))}`,
        `**Recompensa sorteada:** ${code(`${num(config.coinsMin)} – ${num(config.coinsMax)} moedas`)}`,
        `**Mensagem do evento:** ${getBlock(config, "embed").text.trim() ? "`personalizada`" : "`padrão`"} (${modeLabel(getBlock(config, "embed").mode)}) · **Mensagem do ganhador:** ${getBlock(config, "win").text.trim() ? "`personalizada`" : "`padrão`"} (${modeLabel(getBlock(config, "win").mode)})`,
        `**Comando /carteira:** ${code(config.walletEnabled === false ? "desativado" : "ativado")}`,
        `**Limpeza:** embed ${code(onOff(config.deleteEmbed))} · ganhador ${code(onOff(config.deleteWin))} · mensagem de quem digitou ${code(onOff(config.deleteTrigger))}`,
        on && !channel.startsWith("<#") ? "-# O sistema está ativado, mas sem canal definido nenhum evento é enviado." : "",
        !on ? "-# O sistema está desativado: nenhum evento será enviado até você ativar." : "",
      ]
        .filter(Boolean)
        .join("\n")
    )
  );

  const quick = group("Ajustes rápidos", "Os controles principais do evento, cada um na sua linha.");
  addSetting(quick, "Evento de Moedas", `Agora: ${stateTag(on)}. Liga ou desliga o evento.`, btn("em:toggle", on ? "Desativar" : "Ativar", on ? ButtonStyle.Danger : ButtonStyle.Success));
  addSetting(quick, "Canal do evento", "Onde as mensagens do evento são enviadas.", btn("em:canal", "Alterar"));
  addSetting(quick, "Carteira", `Agora: ${stateTag(config.walletEnabled !== false)}. Controla se as moedas vão para a carteira.`, btn("em:carteira", config.walletEnabled === false ? "Ativar" : "Desativar", config.walletEnabled === false ? ButtonStyle.Success : ButtonStyle.Danger));

  const [tabsPicker, tabsContent] = tabsGroup("em:tab", [
    {
      key: "participacao",
      title: "Participação e recompensa",
      desc: "Como as pessoas participam e quanto ganham.",
      buttons: [
        btn("em:comando", "Texto de participação"),
        btn("em:emoji", "Emoji de reação"),
        btn("em:recompensa", "Recompensa"),
        btn("em:intervalo", "Intervalo"),
        btn("em:janela", "Janela"),
        btn("em:limpeza", "Limpeza de mensagens"),
      ],
    },
    {
      key: "mensagens",
      title: "Mensagens",
      desc: "Edite o visual da mensagem do evento e do aviso do ganhador.",
      buttons: [
        btn("em:ed:embed:home", "Mensagem do evento", ButtonStyle.Primary),
        btn("em:ed:win:home", "Mensagem do ganhador", ButtonStyle.Primary),
      ],
    },
  ], tab, 3);
  addBackButton(tabsContent, "back_comunidade");

  return [header, status, quick, tabsPicker, tabsContent];
}

// ---------- emoji de reação ----------

function emojiView(config, { page = 0, total = 0 } = {}) {
  const pages = Math.max(1, Math.ceil(total / 25));
  const paging = total > 25;

  return simplePage("Emoji de reação", "O emoji que o bot usa para reagir à mensagem de cada pessoa que participa do evento.", (body) => {
    body.addTextDisplayComponents(
      text(
        [
          `**Atual:** ${config.reactionEmoji || "🪙"}`,
          "-# Em Escolher emoji você digita o ID do emoji ou seleciona um emoji do servidor na lista.",
          paging
            ? `-# O seletor mostra 25 emojis por vez (lista ${page + 1} de ${pages}, ${total} emojis no servidor). Troque de lista nos botões abaixo.`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      )
    );
    body.addActionRowComponents(row(btn("em:emoji:pick", "Escolher emoji", ButtonStyle.Primary), btn("em:emoji:reset", "Restaurar padrão (🪙)", ButtonStyle.Danger)));
    if (paging) {
      body.addActionRowComponents(
        row(btn("em:emoji:pg:prev", "Lista anterior", ButtonStyle.Secondary, page <= 0), btn("em:emoji:pg:next", "Próxima lista", ButtonStyle.Secondary, page >= pages - 1))
      );
    }
  });
}

// ---------- comando ----------

function comandoView(config) {
  return simplePage("Texto de participação", "O que as pessoas digitam no canal para entrar no sorteio. Você escolhe o texto, sem prefixo.", (body) => {
    body.addTextDisplayComponents(
      text(`**Atual:** ${code(config.command)}\n-# Vale a mensagem inteira igual ao texto, sem diferenciar maiúsculas. Pode ter espaços, símbolos e emojis.`)
    );
    body.addActionRowComponents(row(btn("em:comando:edit", "Editar texto", ButtonStyle.Primary)));
  });
}

// ---------- seleção de canal ----------

function canalView(config, guild) {
  return simplePage("Canal do evento", "Onde a mensagem do evento é enviada a cada intervalo.", (body) => {
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId("em:canal_pick")
      .setPlaceholder("Escolha um canal de texto")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setMinValues(1)
      .setMaxValues(1);
    if (config.channelId && guild?.channels?.cache?.has(config.channelId)) picker.setDefaultChannels(config.channelId);
    body.addTextDisplayComponents(text(`**Canal atual:** ${config.channelId && guild?.channels?.cache?.has(config.channelId) ? `<#${config.channelId}>` : "`Não definido`"}`));
    body.addActionRowComponents(row(picker));
  });
}

// ---------- intervalo ----------

function intervaloView(config) {
  return simplePage("Intervalo entre eventos", "De quanto em quanto tempo um novo evento é enviado.", (body) => {
    body.addTextDisplayComponents(text(`**Atual:** ${code(formatMs(config.intervalMs))}`));
    body.addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId("em:intervalo_pick")
          .setPlaceholder("Escolha o intervalo")
          .addOptions(D.INTERVAL_OPTIONS.map((o) => ({ label: o.label, value: String(o.ms), default: o.ms === config.intervalMs })))
      )
    );
  });
}

// ---------- janela ----------

function janelaView(config) {
  return simplePage("Janela de participação", "Por quanto tempo o evento fica aberto para receber o comando.", (body) => {
    body.addTextDisplayComponents(text(`**Atual:** ${code(formatMs(config.windowMs))}`));
    body.addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId("em:janela_pick")
          .setPlaceholder("Escolha a janela")
          .addOptions(D.WINDOW_OPTIONS.map((o) => ({ label: o.label, value: String(o.ms), default: o.ms === config.windowMs })))
      )
    );
  });
}

// ---------- recompensa ----------

function recompensaView(config) {
  return simplePage("Recompensa", "A faixa de moedas sorteada a cada evento. Escolha uma faixa pronta ou defina o valor que quiser.", (body) => {
    const fixed = config.coinsMin === config.coinsMax;
    body.addTextDisplayComponents(
      text(
        `**Atual:** ${code(fixed ? `${num(config.coinsMin)} moedas (valor fixo)` : `${num(config.coinsMin)} – ${num(config.coinsMax)} moedas`)}\n-# Em Definir valor você digita o mínimo e o máximo. Deixando o máximo vazio, a pessoa sempre ganha o mesmo valor.`
      )
    );
    body.addActionRowComponents(row(btn("em:recompensa:edit", "Definir valor", ButtonStyle.Primary)));
    body.addActionRowComponents(
      row(
        new StringSelectMenuBuilder()
          .setCustomId("em:recompensa_pick")
          .setPlaceholder("Escolha a faixa de moedas")
          .addOptions(
            D.COINS_OPTIONS.map((o) => ({
              label: o.label,
              value: `${o.min}:${o.max}`,
              default: o.min === config.coinsMin && o.max === config.coinsMax,
            }))
          )
      )
    );
  });
}

// ---------- limpeza de mensagens ----------

function limpezaView(config) {
  const header = box().addTextDisplayComponents(
    text("### Limpeza de mensagens"),
    text("-# Apague automaticamente as mensagens do evento para o canal não ficar poluído. Os tempos valem a partir do fim do evento (veja cada item).")
  );

  const toggle = (id, on) => btn(id, on ? "Desativar" : "Ativar", on ? ButtonStyle.Danger : ButtonStyle.Success);

  const embed = box()
    .addTextDisplayComponents(
      text(
        [
          `**Embed do evento**  ${code(config.deleteEmbed ? "apagar" : "manter")}`,
          `-# Quando o evento termina (com ou sem ganhador), a mensagem do evento é apagada. Com isso ligado, a mensagem do ganhador e a de quem digitou (se a exclusão delas estiver ativa) somem junto, no mesmo tempo.`,
          `**Apagar após:** ${code(formatDuration(config.embedDeleteMs))}  ·  contado a partir do fim do evento`,
        ].join("\n")
      )
    )
    .addActionRowComponents(row(toggle("em:limp:embed", config.deleteEmbed)));

  const win = box()
    .addTextDisplayComponents(
      text(
        [
          `**Mensagem do ganhador**  ${code(config.deleteWin ? "apagar" : "manter")}`,
          `**Enviar após:** ${code(formatDuration(config.winSendDelayMs))}  ·  contado a partir do fim do evento`,
          config.deleteEmbed
            ? `**Apagar:** junto com a embed, ${code(formatDuration(config.embedDeleteMs))} após o fim do evento`
            : `**Apagar após:** ${code(formatDuration(config.winDeleteMs))}  ·  contado a partir do envio da mensagem do ganhador`,
          config.deleteWin ? "" : "-# O tempo de apagar só vale com a exclusão ativada.",
        ]
          .filter(Boolean)
          .join("\n")
      )
    )
    .addActionRowComponents(row(toggle("em:limp:win", config.deleteWin)));

  const trigger = box()
    .addTextDisplayComponents(
      text(
        [
          `**Mensagem de quem digitou o comando**  ${code(config.deleteTrigger ? "apagar" : "manter")}`,
          config.deleteEmbed
            ? `**Apagar:** junto com a embed, ${code(formatDuration(config.embedDeleteMs))} após o fim do evento`
            : `**Apagar após:** ${code(formatDuration(config.triggerDeleteMs))}  ·  contado a partir da mensagem da pessoa`,
          config.deleteTrigger && !config.deleteEmbed && config.triggerDeleteMs <= 0
            ? "-# Apagando na hora, o bot não reage com o emoji (a mensagem some antes). Ative a exclusão da embed ou use alguns segundos para a reação aparecer."
            : "-# Vale também para as mensagens repetidas de quem já digitou o comando.",
        ]
          .filter(Boolean)
          .join("\n")
      )
    )
    .addActionRowComponents(row(toggle("em:limp:trigger", config.deleteTrigger)));

  const tempos = box().addTextDisplayComponents(text(`**Sortear o ganhador após o 1º comando:** ${code(config.closeAfterFirstMs > 0 ? formatDuration(config.closeAfterFirstMs) : "desligado")}\n-# Quando a primeira pessoa digita o comando, o evento encerra depois desse tempo e o ganhador é anunciado (nunca passa do fim da janela). Com 0, vale a janela inteira.\n\n**Tempos**\n-# Digite como 0 (na hora), 10s, 5m, 1h ou 1h30m. Com a exclusão da embed ligada, o tempo dela vale também para a mensagem do ganhador e a de quem digitou; os tempos próprios dessas duas só valem com a exclusão da embed desligada.`));
  tempos.addActionRowComponents(row(btn("em:limp:tempos", "Editar tempos", ButtonStyle.Primary)));
  addBackButton(tempos, "em:home");

  return [header, embed, win, trigger, tempos];
}

// ======================= editor das mensagens (estilo n!msg) =======================
//
// Alvos: "embed" (mensagem do evento) e "win" (mensagem do ganhador). Telas: home, text, media, look.

const sourceTag = (source) => (!source ? "`vazia`" : isStored(source) ? "`arquivo enviado`" : "`link`");

const quote = (value, max = 600) =>
  (value.length > max ? `${value.slice(0, max)}...` : value)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

// Select de formato único (igual ao /mensagem): junta o tipo (Componentes V2 ou Embed) com o formato da caixa
const FORMAT_OPTIONS = [
  { value: "box", label: "Caixa", desc: "Componentes V2, com barra de cor" },
  { value: "plain", label: "Solto", desc: "Componentes V2, sem caixa" },
  { value: "image", label: "Só imagem", desc: "Componentes V2, apenas a imagem" },
  { value: "embed", label: "Embed", desc: "Embed clássico do Discord, com barra de cor, texto e imagem" },
];
const formatValue = (b) => (b.mode === "embed" ? "embed" : b.layout);

const PARTS = {
  home: ["Resumo", "Situação da mensagem"],
  text: ["Texto", "Conteúdo, separadores e variáveis"],
  media: ["Mídia", "Imagem principal e miniatura"],
  look: ["Aparência", "Formato, cor e espaçamento"],
};

const varLine = (T) => T.variables.map(([v, d]) => `\`${v}\`  ${d}`);
const colorText = (T, b) => (!b.color && T.defaultColor ? `padrão (${colorLabel(T.defaultColor).toLowerCase()})` : colorLabel(b.color));

// Cabeçalho do editor (igual ao /mensagem): título, frase curta e o seletor principal da parte
function editorHeader(T, target, current) {
  return kitHeader(
    T.title,
    new StringSelectMenuBuilder()
      .setCustomId(`em:ed:${target}:part_pick`)
      .setPlaceholder("Escolha o que editar")
      .addOptions(Object.entries(PARTS).map(([value, [label, description]]) => ({ label, description, value, default: value === current }))),
    { intro: `-# ${T.intro}` }
  );
}

// Fim de cada tela (igual ao /mensagem): setas e prévia dentro do último container e Voltar solto embaixo.
// As setas usam os mesmos botões de navegação que já existiam (em:ed:<alvo>:<parte>).
const PART_ORDER = Object.keys(PARTS);
function editorFinish(containers, target, current, back) {
  const at = PART_ORDER.indexOf(current);
  addEditorFooter(containers[containers.length - 1], {
    left: { id: `em:ed:${target}:${PART_ORDER[at - 1] ?? current}`, disabled: at <= 0 },
    right: { id: `em:ed:${target}:${PART_ORDER[at + 1] ?? current}`, disabled: at >= PART_ORDER.length - 1 },
    preview: { id: `em:ed:${target}:prev` },
    info: `${PARTS[current][0]}  ·  Parte ${at + 1} de ${PART_ORDER.length}`,
  });
  return [...containers, backRow(back)];
}

function editorHome(config, target) {
  const T = D.TARGETS[target];
  const b = getBlock(config, target);
  const len = textLength(b.text);

  const resumo = box().addTextDisplayComponents(
    text(
      [
        "### Resumo",
        `**Texto**  ${len ? `\`${num(len)} caracteres\`` : "`padrão`"}`,
        `**Tipo**  \`${b.mode === "embed" ? "Embed" : "Componentes V2"}\``,
        b.mode === "embed" ? `**Cor**  \`${colorText(T, b)}\`` : `**Formato**  \`${LAYOUTS[b.layout]?.label ?? "Caixa"}\`  ·  **Cor**  \`${colorText(T, b)}\``,
        `**Imagem**  ${sourceTag(b.image)}  ·  **Miniatura**  ${sourceTag(b.thumb)}`,
        b.mode === "embed" ? "" : `**Espaçamento amplo**  \`${yesNo(b.wide)}\``,
        "",
        `-# Variáveis: ${T.variables.map(([v]) => `\`${v}\``).join("  ")}`,
      ]
        .filter((line, i, all) => line !== "" || all[i - 1] !== "")
        .join("\n")
    )
  );

  const acoes = box();
  addFormatSelect(acoes, {
    customId: `em:ed:${target}:layout_home`,
    current: formatValue(b),
    options: FORMAT_OPTIONS,
    hint: "Como a mensagem aparece no canal.",
  });
  acoes.addActionRowComponents(row(btn(`em:ed:${target}:reset`, "Restaurar padrão", ButtonStyle.Danger)));

  return editorFinish([editorHeader(T, target, "home"), resumo, acoes], target, "home", "em:home");
}

function editorText(config, target) {
  const T = D.TARGETS[target];
  const b = getBlock(config, target);
  const empty = !b.text.trim();

  const atual = box()
    .addTextDisplayComponents(
      text(
        [
          "### Texto atual",
          quote(empty ? T.defaultText : b.text),
          empty ? "-# Nenhum texto personalizado: este é o texto padrão." : `-# ${num(b.text.length)} de ${num(T.maxText)} caracteres.`,
        ].join("\n")
      )
    )
    .addActionRowComponents(
      row(btn(`em:ed:${target}:txt`, "Editar texto", ButtonStyle.Primary), btn(`em:ed:${target}:txtx`, "Voltar ao texto padrão", ButtonStyle.Danger, empty))
    );

  const marcadores = box().addTextDisplayComponents(
    text(
      [
        "### Marcadores e variáveis",
        ...(b.mode === "embed"
          ? [
              "`# Título`  a primeira linha em formato de título vira o título da embed",
              "`[separador]`  linha em branco entre trechos",
              "`[separador_largo]`  espaço maior entre trechos",
              "-# Na embed a imagem principal fica no fim e a miniatura no canto.",
            ]
          : [
              "`[separador]`  linha fina entre trechos",
              "`[separador_largo]`  espaço maior entre trechos",
              "`[imagem]`  posição da imagem principal (sem ele, ela vem depois do texto)",
            ]),
        "-# Markdown do Discord funciona normalmente. Emojis do servidor entram como `<:nome:id>`.",
        "",
        "**Variáveis**",
        ...varLine(T).map((l) => `-# ${l}`),
      ].join("\n")
    )
  );

  return editorFinish([editorHeader(T, target, "text"), atual, marcadores], target, "text", `em:ed:${target}:back`);
}

function editorMedia(config, target) {
  const T = D.TARGETS[target];
  const b = getBlock(config, target);

  const principal = box()
    .addTextDisplayComponents(
      text(`### Imagem principal  ${sourceTag(b.image)}\n-# ${b.mode === "embed" ? "Aparece no fim da embed." : "Aparece abaixo do texto."} Envie um arquivo ou use um link (png, jpg, gif ou webp).`)
    )
    .addActionRowComponents(
      row(btn(`em:ed:${target}:img`, b.image ? "Trocar imagem" : "Definir imagem", ButtonStyle.Primary), btn(`em:ed:${target}:imgx`, "Remover imagem", ButtonStyle.Danger, !b.image))
    );

  const miniatura = box()
    .addTextDisplayComponents(
      text(
        `### Miniatura  ${sourceTag(b.thumb)}\n-# ${
          b.mode === "embed"
            ? "Fica no canto superior direito da embed."
            : `Fica ao lado do primeiro trecho de texto. ${b.layout === "image" ? "Não aparece no formato Só imagem." : "Sem texto na mensagem, ela não aparece."}`
        }`
      )
    )
    .addActionRowComponents(
      row(btn(`em:ed:${target}:thumb`, b.thumb ? "Trocar miniatura" : "Definir miniatura", ButtonStyle.Primary), btn(`em:ed:${target}:thumbx`, "Remover miniatura", ButtonStyle.Danger, !b.thumb))
    );

  return editorFinish([editorHeader(T, target, "media"), principal, miniatura], target, "media", `em:ed:${target}:back`);
}

function editorLook(config, target) {
  const T = D.TARGETS[target];
  const b = getBlock(config, target);

  const isEmbed = b.mode === "embed";

  const formato = box().addTextDisplayComponents(
    text(
      isEmbed
        ? "-# Embed clássico: título, texto, imagem e miniatura. Espaçamento e formato da caixa só existem nos Componentes V2."
        : "-# Componentes V2: separadores, formatos e espaçamento. Escolha Embed se preferir a embed clássica."
    )
  );
  addFormatSelect(formato, {
    customId: `em:ed:${target}:layout_pick`,
    current: formatValue(b),
    options: FORMAT_OPTIONS,
    hint: "Como a mensagem aparece no canal.",
  });

  const first = T.defaultColor
    ? { label: `Padrão (${colorLabel(T.defaultColor).toLowerCase()})`, value: "default", default: !b.color }
    : { label: "Sem cor", value: "none", default: !b.color };
  const options = [first];
  if (T.defaultColor) options.push({ label: "Sem cor", value: "none", default: b.color === "none" });
  options.push(...Object.entries(COLORS).map(([value, c]) => ({ label: c.label, value, default: b.color === value })));

  const cor = box()
    .addTextDisplayComponents(
      text(
        `### Cor ${isEmbed ? "da embed" : "da caixa"}  \`${colorText(T, b)}\`\n-# ${
          isEmbed ? "Barra de cor na lateral da embed." : b.layout === "box" ? "Barra de cor na lateral da caixa." : "A cor só vale no formato Caixa."
        }`
      )
    )
    .addActionRowComponents(
      row(new StringSelectMenuBuilder().setCustomId(`em:ed:${target}:color_pick`).setPlaceholder("Escolha uma cor pronta").addOptions(options)),
      row(btn(`em:ed:${target}:hex`, "Cor personalizada"))
    );

  const espaco = box()
    .addTextDisplayComponents(text(`### Espaçamento amplo  \`${b.wide ? "Ligado" : "Desligado"}\`\n-# Todos os separadores da mensagem ficam com espaçamento amplo.`))
    .addActionRowComponents(
      row(b.wide ? btn(`em:ed:${target}:wide`, "Desligar espaçamento", ButtonStyle.Danger) : btn(`em:ed:${target}:wide`, "Ligar espaçamento", ButtonStyle.Success))
    );

  if (isEmbed) return editorFinish([editorHeader(T, target, "look"), formato, cor], target, "look", `em:ed:${target}:back`);
  return editorFinish([editorHeader(T, target, "look"), formato, cor, espaco], target, "look", `em:ed:${target}:back`);
}

function editorReset(target) {
  const T = D.TARGETS[target];
  const header = box().addTextDisplayComponents(text(`### Restaurar ${T.title.toLowerCase()}`));
  const body = box()
    .addTextDisplayComponents(text("### Tem certeza?\n-# O texto, as imagens, a cor e o formato voltam ao padrão. As mensagens já enviadas no canal não mudam."))
    .addActionRowComponents(row(btn(`em:ed:${target}:reset_ok`, "Restaurar tudo", ButtonStyle.Danger), btn(`em:ed:${target}:home`, "Cancelar")));
  return [header, body];
}

const EDITOR_VIEWS = { home: editorHome, text: editorText, media: editorMedia, look: editorLook };

function editorView(config, target, view = "home") {
  return (EDITOR_VIEWS[view] ?? editorHome)(config, target);
}

// ---------- aviso simples ----------

function noticeView(title, body) {
  return [box().addTextDisplayComponents(text(`### ${title}`), text(body))];
}

module.exports = {
  homeView,
  emojiView,
  comandoView,
  canalView,
  intervaloView,
  janelaView,
  recompensaView,
  limpezaView,
  editorView,
  editorReset,
  noticeView,
};
