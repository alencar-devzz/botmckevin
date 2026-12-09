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
  ChannelSelectMenuBuilder,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
} = require("discord.js");
const { EMOJIS, emojiMarkup, resolveEmoji } = require("../utils/post/emojis");
const {
  KEYS,
  DEFAULT_BUTTONS,
  DEFAULT_ORDER,
  DEFAULT_COMMENT_DELETE_PLACEHOLDER,
  DEFAULT_COMMENT_DELETE_TEXT,
} = require("../utils/post/store");

const BUTTON_LABELS = {
  like: "Curtir",
  comment: "Comentar",
  view: "Ver comentários/curtidas",
  delete: "Excluir",
};
const STYLE_LABELS = {
  secondary: "Cinza (sem cor)",
  primary: "Azul",
  success: "Verde",
  danger: "Vermelho",
};
const STYLE_MAP = {
  secondary: ButtonStyle.Secondary,
  primary: ButtonStyle.Primary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};
const POSITION_LABELS = {
  top: "Topo (canto direito da embed)",
  bottom: "Rodapé (linha de botões)",
};

// Config padrão usada quando nenhuma é passada
const FALLBACK_CFG = {
  buttons: DEFAULT_BUTTONS,
  order: DEFAULT_ORDER,
  rowPosition: "below",
  commentDelete: { enabled: true, placeholder: null, text: null, emoji: null },
};

const PER_PAGE = 3; // comentários/curtidas por página
const DEFAULT_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

const text = (content) => new TextDisplayBuilder().setContent(content);
const clip = (value, max) => String(value ?? "").slice(0, max);

// ---------- Painel de configuração (Comunidade e interação → Posts e Instagram) ----------

const ON = { name: "on4", id: "1579996428456034514" };
const OFF = { name: "off4", id: "1579996465475100862" };
const GEAR = { name: "settings2", id: "1579714999436185761" };
const RELOAD = { name: "reload2", id: "1576686116386381984" };
const mk = (e) => `<:${e.name}:${e.id}>`;
const dot = (on) => mk(on ? ON : OFF);

function stateOf(cfg) {
  if (!cfg.channelId) return "Sem canal";
  return cfg.enabled ? "Ativo" : "Desativado";
}

// Mesmo desenho do painel de referência: cada container tem título, descrição em cinza e os seletores
function buildPostsPanel(guild, cfg) {
  const del = cfg.commentDelete;
  const ready = Boolean(cfg.channelId);
  const active = ready && cfg.enabled;

  // 1) Cabeçalho: título + caminho (entra sozinho) + liga/desliga no canto
  const header = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text("## Posts e Instagram"))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId("pcfg_toggle")
            .setEmoji({ ...(active ? ON : OFF) })
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!ready)
        )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("**1 canal** · fotos e vídeos enviados nele viram posts com curtidas e comentários.")
    );

  // 2) Estado
  const state = new ContainerBuilder().addTextDisplayComponents(
    text(
      [
        "### Estado dos posts",
        `• ${dot(active)} **Posts** · ${active ? "ativado" : "desativado"}`,
        `• ${dot(ready)} **Canal** · ${ready ? `<#${cfg.channelId}>` : "pendente"}`,
        `• ${mk(GEAR)} **Linha de botões** · ${cfg.rowPosition === "above" ? "acima" : "abaixo"} da mídia`,
        `• ${dot(del.enabled)} **Menu de remover comentário** · ${del.enabled ? "ativo" : "desativado"}`,
      ].join("\n")
    )
  );

  // 3) Canal (esvaziar o seletor remove o canal) + posição da linha de botões
  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId("pcfg_channel")
    .setPlaceholder("Canal de posts")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(1);
  if (cfg.channelId && guild.channels.cache.has(cfg.channelId)) {
    channelSelect.setDefaultChannels(cfg.channelId);
  }

  const channels = new ContainerBuilder()
    .addTextDisplayComponents(
      text(
        "### Canal dos posts\nUm destino só; o bot reposta as fotos e vídeos nele. Limpe a seleção para remover o canal."
      )
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(channelSelect))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text("**Linha de botões**\nPosição dos botões em relação à mídia."))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("pcfg_rowsel")
          .setPlaceholder("Posição da linha de botões")
          .addOptions(
            { label: "Abaixo da mídia", value: "below", default: cfg.rowPosition !== "above" },
            { label: "Acima da mídia", value: "above", default: cfg.rowPosition === "above" }
          )
      )
    );

  // 4) Botões do post (restaurar tudo no canto)
  const buttonsPanel = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text("### Botões do post\nEmoji, cor e posição de cada botão.")
        )
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId("pcfg_reset_all")
            .setEmoji({ ...RELOAD })
            .setStyle(ButtonStyle.Secondary)
        )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("pcfg_pick")
          .setPlaceholder("Escolha um botão para editar...")
          .addOptions(
            KEYS.map((key) => ({
              label: BUTTON_LABELS[key],
              description: `Cor: ${STYLE_LABELS[cfg.buttons[key].style]} · ${
                cfg.buttons[key].position === "top" ? "Topo" : "Rodapé"
              }`,
              value: key,
            }))
          )
      )
    );

  // 5) Menu de remover comentário (liga/desliga no canto)
  const delPanel = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text(
            [
              "### Menu de remover comentário",
              "Quem comentou vê um menu só para ele, na aba de comentários, para apagar o próprio comentário.",
            ].join("\n")
          )
        )
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId("pcfg_cdel_toggle")
            .setEmoji({ ...(del.enabled ? ON : OFF) })
            .setStyle(ButtonStyle.Secondary)
        )
    )
    .addTextDisplayComponents(
      text(
        [
          `• **Texto do menu** · ${clip(del.placeholder || DEFAULT_COMMENT_DELETE_PLACEHOLDER, 80)}`,
          `• **Emoji** · ${del.emoji ? emojiMarkup(resolveEmoji(del.emoji)).trim() : "nenhum"}`,
        ].join("\n")
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("pcfg_cdel_sel")
          .setPlaceholder("Gerenciar o menu...")
          .addOptions(
            { label: "Personalizar", description: "Texto do menu, aviso e emoji.", value: "edit" },
            { label: "Restaurar padrão", description: "Volta o menu ao original.", value: "reset" }
          )
      )
    );

  // Linha de baixo (fora dos containers)
  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("back_comunidade").setLabel("Voltar").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("pcfg_refresh").setEmoji({ ...RELOAD }).setStyle(ButtonStyle.Secondary)
  );

  return [header, state, channels, buttonsPanel, delPanel, nav];
}

// ---------- Painel de um botão (emoji / cor / posição) ----------

function previewOf(cfg) {
  const render = (key) => emojiMarkup(resolveEmoji(cfg.buttons[key].emoji, EMOJIS[key])).trim();
  const top = KEYS.find((key) => cfg.buttons[key].position === "top");
  const row = cfg.order.filter((key) => cfg.buttons[key].position === "bottom").map(render);
  return [
    `Topo: ${top ? render(top) : "`nenhum`"}`,
    `Rodapé (${cfg.rowPosition === "above" ? "acima" : "abaixo"} da mídia): ${
      row.length ? row.join("  ") : "`nenhum`"
    }`,
  ].join("\n");
}

function buildPostButtonPanel(cfg, key) {
  const button = cfg.buttons[key];
  const emoji = resolveEmoji(button.emoji, EMOJIS[key]);
  const bottomKeys = cfg.order.filter((k) => cfg.buttons[k].position === "bottom");
  const index = bottomKeys.indexOf(key);

  const header = new ContainerBuilder()
    .addTextDisplayComponents(text(`## Botão: ${BUTTON_LABELS[key]}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text(
        [
          `**Emoji** · ${emojiMarkup(emoji).trim()}${button.emoji ? "" : " (padrão)"}`,
          `**Cor** · ${STYLE_LABELS[button.style]}`,
          `**Posição** · ${POSITION_LABELS[button.position]}`,
        ].join("\n")
      )
    );

  const body = new ContainerBuilder()
    .addTextDisplayComponents(text("### Prévia da posição"), text(previewOf(cfg)))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text("### Cor"),
      text("-# Escolha \"Cinza\" para remover a cor do botão.")
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pcfg_color:${key}`)
          .setPlaceholder("Cor do botão")
          .addOptions(
            Object.entries(STYLE_LABELS).map(([value, label]) => ({
              label,
              value,
              default: button.style === value,
            }))
          )
      )
    )
    .addTextDisplayComponents(
      text("### Posição"),
      text("-# Só um botão cabe no topo: ao escolher topo, o que estava lá volta para o rodapé.")
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pcfg_pos:${key}`)
          .setPlaceholder("Posição do botão")
          .addOptions(
            Object.entries(POSITION_LABELS).map(([value, label]) => ({
              label,
              value,
              default: button.position === value,
            }))
          )
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`pcfg_emoji:${key}`)
          .setLabel("Alterar emoji")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`pcfg_left:${key}`)
          .setLabel("Esquerda")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(button.position !== "bottom" || index <= 0),
        new ButtonBuilder()
          .setCustomId(`pcfg_right:${key}`)
          .setLabel("Direita")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(button.position !== "bottom" || index === -1 || index >= bottomKeys.length - 1),
        new ButtonBuilder()
          .setCustomId(`pcfg_resetbtn:${key}`)
          .setLabel("Restaurar")
          .setStyle(ButtonStyle.Danger)
      )
    );
  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("pcfg_back").setLabel("Voltar").setStyle(ButtonStyle.Secondary)
  );

  return [header, body, nav];
}

// ---------- O post (container sem cor) ----------

// post: { authorId, content, likes: [], comments: [] }
// mediaUrls: urls (ou attachment://nome) das fotos/vídeos
function buildPostButton(key, post, cfg) {
  const conf = cfg.buttons[key];
  const button = new ButtonBuilder()
    .setCustomId(`post_${key}`)
    .setEmoji(resolveEmoji(conf.emoji, EMOJIS[key]))
    .setStyle(STYLE_MAP[conf.style] ?? ButtonStyle.Secondary);

  if (key === "like") button.setLabel(String(post.likes.length));
  if (key === "comment") button.setLabel(String(post.comments.length));
  return button;
}

function buildPostContainer(post, mediaUrls, cfg = FALLBACK_CFG) {
  const container = new ContainerBuilder();
  const authorLine = text(`${emojiMarkup(EMOJIS.instagram)}<@${post.authorId}>`);

  // Botão do topo: canto direito, em cima da embed (padrão: ver comentários/curtidas)
  const topKey = KEYS.find((key) => cfg.buttons[key].position === "top");
  if (topKey) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(authorLine)
        .setButtonAccessory(buildPostButton(topKey, post, cfg))
    );
  } else {
    container.addTextDisplayComponents(authorLine);
  }

  if (post.content && post.content.trim()) {
    container.addTextDisplayComponents(text(clip(post.content, 3500)));
  }

  // Linha de botões do rodapé (na ordem configurada)
  const rowKeys = cfg.order.filter((key) => cfg.buttons[key].position === "bottom");
  const row = rowKeys.length
    ? new ActionRowBuilder().addComponents(rowKeys.map((key) => buildPostButton(key, post, cfg)))
    : null;

  container.addSeparatorComponents(new SeparatorBuilder());
  if (row && cfg.rowPosition === "above") container.addActionRowComponents(row);
  container.addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(
      mediaUrls.map((url) => new MediaGalleryItemBuilder().setURL(url))
    )
  );
  if (row && cfg.rowPosition !== "above") {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addActionRowComponents(row);
  }

  return container;
}

// ---------- Comentários / Curtidas (resposta efêmera) ----------

function paginate(list, page) {
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  return {
    items: list.slice((current - 1) * PER_PAGE, current * PER_PAGE),
    page: current,
    pages,
  };
}

// view: "c" = comentários, "l" = curtidas
// avatars: Map(userId -> url da foto)
// own: comentários de quem está vendo (para o menu de remover); deleteCfg: cfg.commentDelete
function buildInteractionsView({
  messageId,
  post,
  view,
  page,
  pages,
  items,
  avatars,
  own = [],
  deleteCfg = FALLBACK_CFG.commentDelete,
}) {
  const isLikes = view === "l";
  const total = isLikes ? post.likes.length : post.comments.length;

  const toggle = new ButtonBuilder()
    .setCustomId(`post_switch:${messageId}:${isLikes ? "c" : "l"}`)
    .setLabel(isLikes ? "Comentários" : "Curtidas")
    .setEmoji(isLikes ? EMOJIS.comment : EMOJIS.like)
    .setStyle(ButtonStyle.Secondary);

  const container = new ContainerBuilder().addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        text(isLikes ? "### Curtidas" : "### Comentários"),
        text(
          isLikes
            ? `-# ${total} ${total === 1 ? "curtida" : "curtidas"} neste post.`
            : `-# ${total} ${total === 1 ? "comentário" : "comentários"} neste post.`
        )
      )
      .setButtonAccessory(toggle)
  );

  container.addSeparatorComponents(new SeparatorBuilder());

  if (total === 0) {
    container.addTextDisplayComponents(
      text(
        isLikes
          ? "Ninguém curtiu este post ainda. Seja a primeira pessoa a curtir!"
          : "Ainda não há comentários neste post. Seja a primeira pessoa a comentar!"
      )
    );
    return [container];
  }

  for (const item of items) {
    const userId = isLikes ? item : item.userId;
    const body = isLikes
      ? `**Usuário:** <@${userId}> · curtiu este post`
      : `**Autor:** <@${userId}> · ${item.text}`;

    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(body))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatars.get(userId) ?? DEFAULT_AVATAR))
    );
  }

  container
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text(`-# Página atual: ${page}`))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`post_nav:${messageId}:${view}:${page - 1}`)
          .setLabel("Voltar")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page <= 1),
        new ButtonBuilder()
          .setCustomId("post_page")
          .setLabel(`${page}/${pages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`post_nav:${messageId}:${view}:${page + 1}`)
          .setLabel("Avançar")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page >= pages)
      )
    );

  // Menu de remover o próprio comentário: só aparece para quem tem comentário neste post
  if (!isLikes && deleteCfg.enabled && own.length) {
    const select = new StringSelectMenuBuilder()
      .setCustomId(`post_delcmt:${messageId}:${page}`)
      .setPlaceholder(clip(deleteCfg.placeholder || DEFAULT_COMMENT_DELETE_PLACEHOLDER, 150))
      .setMinValues(1)
      .setMaxValues(1);
    // Opções de select aceitam só o formato { name, id, animated }
    const resolved = deleteCfg.emoji ? resolveEmoji(deleteCfg.emoji) : null;
    const emoji = typeof resolved === "string" ? { name: resolved } : resolved;

    select.addOptions(
      own.slice(-25).map((comment) => {
        const option = {
          label: clip(String(comment.text).replace(/\s+/g, " ").trim() || "Comentário", 100),
          description: clip(
            new Date(comment.createdAt).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
              dateStyle: "short",
              timeStyle: "short",
            }),
            100
          ),
          value: String(new Date(comment.createdAt).getTime()),
        };
        if (emoji) option.emoji = emoji;
        return option;
      })
    );

    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(text(`-# ${clip(deleteCfg.text || DEFAULT_COMMENT_DELETE_TEXT, 200)}`))
      .addActionRowComponents(new ActionRowBuilder().addComponents(select));
  }

  return [container];
}

function buildPostMissing() {
  return [
    new ContainerBuilder().addTextDisplayComponents(
      text("### Post indisponível"),
      text("-# Este post não existe mais.")
    ),
  ];
}

module.exports = {
  buildPostsPanel,
  buildPostButtonPanel,
  buildPostContainer,
  buildInteractionsView,
  buildPostMissing,
  paginate,
};
