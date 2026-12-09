const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ActionRowBuilder,
} = require("discord.js");
const { addBackButton, buildBackButton } = require("./backButton");
const {
  ACTIVITY_TYPES,
  PRESENCE_STATUS,
  CFG_KEY,
  STATUS_TEXT_MAX,
  activeKind,
  statusFields,
  missingFields,
} = require("../utils/botPresence");

// Mesmos ícones dos painéis de Tickets
const EMOJI = {
  edit: { name: "pencil4", id: "1579704719960580226" },
  gallery: { name: "galery2", id: "1579704882741514280" },
  trash: { name: "trash", id: "1576686145683718164" },
  back: { name: "return", id: "1576686097830781123" },
  home: { name: "home", id: "1576686016629051475" },
  categories: { name: "left2", id: "1576686022643814480" },
};

const DEFAULT_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3500));
const sep = () => new SeparatorBuilder();
const yesNo = (value) => (value ? "Definido" : "Não definido");

// Texto curto e seguro para mostrar dentro de `crase`
function short(value, max = 60) {
  if (!value) return "Não definido";
  const clean = String(value).replaceAll("`", "'").replaceAll("\n", " ");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function button(customId, label, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);
}

function iconButton(customId, emoji, { style = ButtonStyle.Secondary, disabled = false } = {}) {
  return new ButtonBuilder().setCustomId(customId).setEmoji({ ...emoji }).setStyle(style).setDisabled(disabled);
}

// Linha de configuração: texto à esquerda, botão só com ícone à direita
function item(lines, customId, { emoji = EMOJI.edit, ...opts } = {}) {
  return new SectionBuilder()
    .addTextDisplayComponents(text(lines.join("\n")))
    .setButtonAccessory(iconButton(customId, emoji, opts));
}

// Texto à esquerda, foto à direita
function itemWithThumb(lines, url) {
  return new SectionBuilder()
    .addTextDisplayComponents(...lines.map(text))
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(url || DEFAULT_AVATAR));
}

function tabHeader(title, tabName) {
  return new ContainerBuilder().addTextDisplayComponents(
    text(`## ${title}`),
    text(`-# Você está na aba de configurações de **${tabName}** do bot.`)
  );
}

// ---------- Painel principal da aparência ----------

function buildAparenciaPanel({ prefix, name, statusText, avatarURL, hasAvatar, hasBanner }) {
  // Topo: título, resumo e foto atual do bot
  const header = new ContainerBuilder()
    .addTextDisplayComponents(
      text("## Aparência do bot"),
      text("-# Personalize a identidade do bot: avatar, banner, prefixo, nome e status.")
    )
    .addSeparatorComponents(sep())
    .addSectionComponents(
      itemWithThumb(
        [
          "**Visão geral**",
          `**Nome:** \`${short(name)}\` · **Prefixo:** \`${short(prefix)}\`\n**Status:** \`${short(statusText)}\``,
          `**Avatar:** \`${yesNo(hasAvatar)}\` · **Banner:** \`${yesNo(hasBanner)}\``,
        ],
        avatarURL
      )
    );

  const avatar = new ContainerBuilder().addSectionComponents(
    item(
      [
        "### Avatar e Banner",
        `-# Foto de perfil e capa do bot · Avatar: \`${yesNo(hasAvatar)}\` · Banner: \`${yesNo(hasBanner)}\``,
      ],
      "apar_open:avatar"
    )
  );

  const prefixo = new ContainerBuilder().addSectionComponents(
    item(
      ["### Prefixo", `-# Símbolo antes dos comandos de texto · Atual: \`${short(prefix)}\``],
      "apar_open:prefixo"
    )
  );

  const nome = new ContainerBuilder().addSectionComponents(
    item(["### Nome", `-# Nome de exibição do bot · Atual: \`${short(name)}\``], "apar_open:nome")
  );

  const status = new ContainerBuilder().addSectionComponents(
    item(
      ["### Status", `-# Atividade exibida abaixo do nome · Atual: \`${short(statusText)}\``],
      "apar_open:status"
    )
  );

  // Fora do container: Home (menu principal, com o botão Funções) e ⬅️ (aba de categorias)
  const nav = new ActionRowBuilder().addComponents(
    iconButton("back_main", EMOJI.home),
    iconButton("back_sistemas", EMOJI.categories)
  );

  return [header, avatar, prefixo, nome, status, nav];
}

// ---------- Avatar e Banner ----------

function buildAvatarBannerPanel({ hasAvatar, hasBanner, avatarURL, bannerURL }) {
  const overview = new ContainerBuilder().addTextDisplayComponents(
    text("**Situação atual**"),
    text(`**Avatar:** \`${yesNo(hasAvatar)}\` · **Banner:** \`${yesNo(hasBanner)}\``),
    text(
      "-# Formatos aceitos: png, jpg, gif ou webp. Envie um arquivo ou o link de uma imagem. O Discord limita trocas frequentes."
    )
  );

  const avatar = new ContainerBuilder()
    .addSectionComponents(
      itemWithThumb(
        [
          "### Avatar",
          "-# Foto de perfil do bot, exibida nas mensagens e na lista de membros.",
          `-# Estado: \`${yesNo(hasAvatar)}\``,
        ],
        avatarURL
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        iconButton("apar_avatar_set", EMOJI.gallery, { disabled: hasAvatar }),
        iconButton("apar_avatar_del", EMOJI.trash, { style: ButtonStyle.Danger, disabled: !hasAvatar })
      )
    );

  const banner = new ContainerBuilder()
    .addTextDisplayComponents(
      text("### Banner"),
      text("-# Capa exibida no topo do perfil do bot."),
      text(`-# Estado: \`${yesNo(hasBanner)}\``)
    );
  if (hasBanner && bannerURL) {
    banner.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(bannerURL))
    );
  }
  banner.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      iconButton("apar_banner_set", EMOJI.gallery, { disabled: hasBanner }),
      iconButton("apar_banner_del", EMOJI.trash, { style: ButtonStyle.Danger, disabled: !hasBanner })
    )
  );
  addBackButton(banner, "apar_back");

  return [tabHeader("Avatar e Banner", "Avatar e Banner"), overview, avatar, banner];
}

// ---------- Prefixo ----------

function buildPrefixoPanel({ prefix }) {
  const p = short(prefix, 5);

  const container = new ContainerBuilder()
    .addSectionComponents(
      item(
        [
          "### Prefixo",
          "-# Símbolo que vem antes dos comandos de texto do bot.",
          `**Atual:** \`${p}\``,
        ],
        "apar_prefixo_set"
      )
    )
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text("**Exemplos de uso**"),
      text(`-# \`${p}menu\` · \`${p}limpar\` · \`${p}regras\``),
      text("-# Até 5 caracteres, sem espaços. A mudança vale para este servidor.")
    );
  addBackButton(container, "apar_back");

  return [tabHeader("Prefixo", "Prefixo"), container];
}

// ---------- Nome ----------

function buildNomePanel({ name, avatarURL }) {
  const container = new ContainerBuilder();
  container.addSectionComponents(
    item(
      [
        "### Nome",
        "-# Nome de exibição do bot no servidor.",
        `**Atual:** \`${short(name, 32)}\``,
      ],
      "apar_nome_set"
    )
  );
  container
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(
      text("**Antes de alterar**"),
      text("-# Use entre 2 e 32 caracteres. O Discord limita trocas de nome com frequência.")
    );
  addBackButton(container, "apar_back");

  return [tabHeader("Nome", "Nome"), container];
}

// ---------- Status ----------
//
// Um módulo (container) para cada tipo de status. Só UM fica ativo por vez:
//   - nenhum ativo  -> todos com "Ativar" liberado e "Desativar" travado;
//   - um ativo      -> ele fica com "Desativar" liberado + botões de edição + presença,
//                      e TODOS os outros ficam com os dois botões travados.
// As configurações (texto, link, linha extra) são editadas aqui mesmo, sem modal:
// o botão pede para enviar o valor no chat (veja handlers/aparenciaHandlers.js).
//
// Limite do Discord: 40 componentes por mensagem. Pior caso (Transmitindo ativo):
//   título 2 + 5 módulos travados x 5 + módulo ativo 10 + Voltar 3 = 40 (39 depois que o /menu move o Voltar).
// Módulo novo ou botão novo estoura o limite: confira com o teste antes de mexer.

const ON_EMOJI = "<:on4:1579996428456034514>";
const OFF_EMOJI = "<:off4:1579996465475100862>";

function buildStatusModule({ kind, cfg, active, waiting }) {
  const info = ACTIVITY_TYPES[kind];
  const isActive = active === kind;

  const lines = [`### ${isActive ? ON_EMOJI : OFF_EMOJI} ${info.label}`, `-# ${info.hint}`];

  if (isActive) {
    const fields = statusFields(kind);
    lines.push(fields.map((f) => `**${f.label}:** \`${short(cfg[CFG_KEY[f.field]])}\``).join(" · "));

    const missing = missingFields(cfg);
    if (missing.length) {
      lines.push(`-# Defina o(s) campo(s) pendente(s) para o status aparecer: **${missing.join(", ")}**.`);
    }

    const waitingField = fields.find((f) => f.field === waiting);
    if (waitingField) {
      lines.push(
        `-# Envie no chat ${waitingField.ask} (até ${STATUS_TEXT_MAX} caracteres). Você tem 60s · digite \`cancelar\` para sair.`
      );
    }
  }

  const container = new ContainerBuilder().addTextDisplayComponents(text(lines.join("\n")));

  // Ativar/Desativar ficam à esquerda; os de edição vêm logo depois (só no módulo ativo)
  const buttons = [
    button(`apar_st_on:${kind}`, "Ativar", { style: ButtonStyle.Success, disabled: Boolean(active) }),
    button(`apar_st_off:${kind}`, "Desativar", { style: ButtonStyle.Danger, disabled: !isActive }),
  ];
  if (isActive) {
    for (const f of statusFields(kind)) {
      buttons.push(
        button(`apar_st_edit:${f.field}`, f.label, {
          style: waiting === f.field ? ButtonStyle.Primary : ButtonStyle.Secondary,
        })
      );
    }
  }
  container.addActionRowComponents(new ActionRowBuilder().addComponents(...buttons));

  if (isActive) {
    const presenceSelect = new StringSelectMenuBuilder()
      .setCustomId("apar_status_presenca")
      .setPlaceholder("Presença do bot")
      .addOptions(
        Object.entries(PRESENCE_STATUS).map(([value, p]) => ({
          label: p.label,
          description: p.description,
          value,
          default: value === (cfg.presenceStatus || "online"),
        }))
      );
    container.addActionRowComponents(new ActionRowBuilder().addComponents(presenceSelect));
  }

  return container;
}

// cfg = config salvo do bot · statusText = o que o bot mostra agora · waiting = campo esperando texto no chat
function buildStatusPanel({ cfg, statusText, waiting = null }) {
  const active = activeKind(cfg);

  const header = new ContainerBuilder().addTextDisplayComponents(
    text(
      [
        "## Status",
        "-# Você está na aba de configurações de **Status** do bot. Só um status fica ativo por vez.",
        `**Atual:** \`${short(statusText)}\``,
      ].join("\n")
    )
  );

  const modules = Object.keys(ACTIVITY_TYPES).map((kind) => buildStatusModule({ kind, cfg, active, waiting }));

  // Container só com o Voltar (sem separador, para economizar componentes); o /menu o move para fora
  const back = new ContainerBuilder().addActionRowComponents(buildBackButton("apar_back"));

  return [header, ...modules, back];
}

module.exports = {
  buildAparenciaPanel,
  buildAvatarBannerPanel,
  buildPrefixoPanel,
  buildNomePanel,
  buildStatusPanel,
};
