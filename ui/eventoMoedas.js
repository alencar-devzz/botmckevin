const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
} = require("discord.js");
const D = require("../utils/eventoMoedas/defaults");
const { COLORS, colorLabel } = require("../utils/msgBuilder/store");

// ---- helpers visuais (mesmo padrão do Anti-Raid / Criador de mensagens) ----
const text   = (c) => new TextDisplayBuilder().setContent(String(c).slice(0, 3800));
const clip   = (v, n) => { const s = String(v ?? ""); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const divider= () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const btn    = (id, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(clip(label, 80)).setStyle(style).setDisabled(disabled);
const row    = (...cs) => new ActionRowBuilder().addComponents(...cs);
const box    = () => new ContainerBuilder();
const tag    = (on) => (on ? "`Ligado`" : "`Desligado`");
const code   = (v) => `\`${String(v ?? "—").replaceAll("`", "'")}\``;

function formatMs(ms) {
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m}min`;
  const h = Math.round(m / 60);
  return `${h}h`;
}

// ---- tela principal ----

function homeView(config) {
  const isOn = config.enabled;

  const head = box().addTextDisplayComponents(
    text("## 🪙 Evento de Moedas"),
    text(
      [
        `-# Drops automáticos de moedas no servidor.`,
        "",
        `**Estado**  ${tag(isOn)}`,
        `**Canal**   ${config.channelId ? `<#${config.channelId}>` : code("não definido")}`,
        `**Comando** ${code("n!" + config.command)}`,
        `**Intervalo** ${code(formatMs(config.intervalMs))}`,
        `**Janela**  ${code(formatMs(config.windowMs))}`,
        `**Moedas**  ${code(`${config.coinsMin} – ${config.coinsMax}`)}`,
        `**Emoji**   ${config.reactionEmoji || code("🪙")}`,
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      btn(
        "em:toggle",
        isOn ? "Desligar" : "Ligar",
        isOn ? ButtonStyle.Danger : ButtonStyle.Success
      ),
      btn("em:canal",    "Canal"),
      btn("em:comando",  "Comando"),
      btn("em:emoji",    "Emoji de reação")
    ),
    row(
      btn("em:recompensa", "Recompensa"),
      btn("em:intervalo",  "Intervalo"),
      btn("em:janela",     "Janela"),
      btn("em:embed",      "Mensagem do evento", ButtonStyle.Primary)
    ),
    row(
      btn("em:ganhador", "Mensagem do ganhador")
    )
  );

  return [head];
}

// ---- seleção de emoji de reação ----

function emojiView(config) {
  const head = box().addTextDisplayComponents(
    text("### Emoji de reação"),
    text(
      [
        `Atual: ${config.reactionEmoji || "🪙"}`,
        "",
        "Digite o emoji no chat para salvar. Pode ser:",
        "-# • Um emoji unicode  →  🪙  💰  🎉",
        "-# • Um emoji personalizado do servidor  →  `<:nome:id>`",
        "",
        "-# O bot vai reagir com esse emoji em cada mensagem dos participantes.",
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(btn("em:emoji:reset", "Restaurar padrão (🪙)", ButtonStyle.Danger))
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Voltar")));
  return [head];
}

// ---- seleção de canal ----

function canalView(config) {
  const head = box().addTextDisplayComponents(
    text("### Canal do evento"),
    text("Escolha o canal onde a embed de moedas será enviada periodicamente.")
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      new ChannelSelectMenuBuilder()
        .setCustomId("em:canal_pick")
        .setPlaceholder("Escolha um canal de texto")
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Voltar")));

  return [head];
}

// ---- seleção de intervalo ----

function intervaloView(config) {
  const head = box().addTextDisplayComponents(
    text("### Intervalo entre eventos"),
    text(`Atual: ${code(formatMs(config.intervalMs))}`)
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId("em:intervalo_pick")
        .setPlaceholder("Escolha o intervalo")
        .addOptions(
          D.INTERVAL_OPTIONS.map((o) => ({
            label: o.label,
            value: String(o.ms),
            default: o.ms === config.intervalMs,
          }))
        )
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Voltar")));
  return [head];
}

// ---- seleção de janela ----

function janelaView(config) {
  const head = box().addTextDisplayComponents(
    text("### Janela de participação"),
    text(
      [
        `Quanto tempo o evento fica aberto para receber o comando.`,
        `Atual: ${code(formatMs(config.windowMs))}`,
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId("em:janela_pick")
        .setPlaceholder("Escolha a janela")
        .addOptions(
          D.WINDOW_OPTIONS.map((o) => ({
            label: o.label,
            value: String(o.ms),
            default: o.ms === config.windowMs,
          }))
        )
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Voltar")));
  return [head];
}

// ---- seleção de recompensa ----

function recompensaView(config) {
  const head = box().addTextDisplayComponents(
    text("### Recompensa"),
    text(
      [
        "Escolha o intervalo de moedas sorteado a cada evento.",
        `Atual: ${code(`${config.coinsMin} – ${config.coinsMax} moedas`)}`,
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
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
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Voltar")));
  return [head];
}

// ---- editor de embed (estilo n!msg) ----
//
// Áreas: texto, cor, imagem e preview.
// IDs: "em:embed:<ação>"

function embedView(config) {
  const b = config.block ?? {};

  const head = box().addTextDisplayComponents(
    text("### Mensagem do evento"),
    text(
      [
        "Monte a embed que aparece no canal quando o evento começa.",
        "",
        `**Texto**  ${b.text ? `${String(b.text).length} caracteres` : code("vazio")}`,
        `**Cor**    ${b.color ? code(b.color) : code("padrão")}`,
        `**Imagem** ${b.image ? code("definida") : code("nenhuma")}`,
        "",
        `-# Variáveis disponíveis: ${D.EMBED_VARIABLES.map(([v]) => `\`${v}\``).join("  ")}`,
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      btn("em:embed:texto",   "Editar texto",  ButtonStyle.Primary),
      btn("em:embed:cor",     "Cor"),
      btn("em:embed:imagem",  "Imagem"),
      btn("em:embed:preview", "Prévia")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Voltar")));
  return [head];
}

// ---- seleção de cor da embed ----

function embedCorView(config) {
  const head = box().addTextDisplayComponents(
    text("### Cor da barra lateral"),
    text(`Atual: ${code(config.block?.color ?? "padrão")}`)
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId("em:embed:cor_pick")
        .setPlaceholder("Escolha uma cor")
        .addOptions([
          { label: "Padrão (sem cor)", value: "none", default: !config.block?.color },
          ...Object.entries(COLORS).map(([key, c]) => ({
            label: c.label,
            value: key,
            default: config.block?.color === key,
          })),
        ])
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:embed", "Voltar")));
  return [head];
}

// ---- editor de texto da embed (instrução — texto entra por mensagem normal) ----

function embedTextoView(config) {
  const head = box().addTextDisplayComponents(
    text("### Texto da embed do evento"),
    text(
      [
        "Digite o texto no chat e o bot o salva automaticamente.",
        "Use markdown do Discord, `[separador]` para linhas finas e `[separador_largo]` para espaços maiores.",
        "",
        "**Variáveis disponíveis**",
        ...D.EMBED_VARIABLES.map(([v, d]) => `-# \`${v}\`  ${d}`),
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  // Área de texto inline (o handler aguarda a próxima mensagem do autor no canal efêmero)
  head.addActionRowComponents(
    row(btn("em:embed:texto_clear", "Limpar texto", ButtonStyle.Danger))
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:embed", "Voltar")));
  return [head];
}

// ---- editor da mensagem de ganhador ----

function ganhadorView(config) {
  const head = box().addTextDisplayComponents(
    text("### Mensagem do ganhador"),
    text(
      [
        "Texto enviado no canal quando o evento termina e um ganhador é sorteado.",
        "",
        `**Texto** ${config.winText ? `${config.winText.length} caracteres` : code("padrão")}`,
        `**Cor**   ${config.winColor ? code(config.winColor) : code("verde")}`,
        "",
        `-# Variáveis: ${D.WIN_VARIABLES.map(([v]) => `\`${v}\``).join("  ")}`,
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      btn("em:ganhador:texto",  "Editar texto",  ButtonStyle.Primary),
      btn("em:ganhador:cor",    "Cor"),
      btn("em:ganhador:reset",  "Restaurar padrão", ButtonStyle.Danger)
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:home", "Voltar")));
  return [head];
}

// ---- seleção de cor do ganhador ----

function ganhadorCorView(config) {
  const head = box().addTextDisplayComponents(
    text("### Cor da mensagem de ganhador"),
    text(`Atual: ${code(config.winColor ?? "verde")}`)
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId("em:ganhador:cor_pick")
        .setPlaceholder("Escolha uma cor")
        .addOptions(
          Object.entries(COLORS).map(([key, c]) => ({
            label: c.label,
            value: key,
            default: (config.winColor ?? "verde") === key,
          }))
        )
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:ganhador", "Voltar")));
  return [head];
}

// ---- editor de texto do ganhador ----

function ganhadorTextoView(config) {
  const head = box().addTextDisplayComponents(
    text("### Texto do anúncio de ganhador"),
    text(
      [
        "Digite o texto no chat para salvar. Use markdown e `[separador]`.",
        "",
        "**Variáveis disponíveis**",
        ...D.WIN_VARIABLES.map(([v, d]) => `-# \`${v}\`  ${d}`),
      ].join("\n")
    )
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(
    row(btn("em:ganhador:texto_clear", "Limpar (volta ao padrão)", ButtonStyle.Danger))
  );
  head.addSeparatorComponents(divider());
  head.addActionRowComponents(row(btn("em:ganhador", "Voltar")));
  return [head];
}

// ---- aviso simples ----

function noticeView(title, body) {
  return [box().addTextDisplayComponents(text(`### ${title}`), text(body))];
}

module.exports = {
  homeView,
  emojiView,
  canalView,
  intervaloView,
  janelaView,
  recompensaView,
  embedView,
  embedCorView,
  embedTextoView,
  ganhadorView,
  ganhadorCorView,
  ganhadorTextoView,
  noticeView,
};
