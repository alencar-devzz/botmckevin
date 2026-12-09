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
const ICO = {
  channel: { name: "hashtag", id: "1576686055740932290" },
  touch: { name: "interaction", id: "1576686140130459881" },
  note: { name: "pencil4", id: "1579704719960580226" },
  reload: { name: "reload2", id: "1576686116386381984" },
  gear: { name: "settings2", id: "1579714999436185761" },
};
const mk = (e) => `<:${e.name}:${e.id}>`;
const dot = (on) => mk(on ? ON : OFF);

function stateOf(cfg) {
  if (!cfg.channelId) return "Sem canal";
  return cfg.enabled ? "Ativo" : "Desativado";
}

function buildPostsPanel(guild, cfg) {
  const del = cfg.commentDelete;
  const ready = Boolean(cfg.channelId);
  const active = ready && cfg.enabled;

  // Cabeçalho: título + caminho (entra sozinho) + liga/desliga no canto, resumo embaixo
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
      text("**1 canal** · cada foto ou vídeo enviado nele vira um post com curtidas e comentários.")
    );

  // Estado: lista com marcador e ícone em todas as linhas
  const state = new ContainerBuilder().addTextDisplayComponents(
    text(
      [
        "### Estado dos posts",
        `• ${dot(active)} **Posts** · ${active ? "ativado" : "desativado"}`,
        `• ${mk(ICO.channel)} **Canal** · ${ready ? `<#${cfg.channelId}>` : "pendente"}`,
        `• ${mk(ICO.touch)} **Linha de botões** · ${cfg.rowPosition === "above" ? "acima" : "abaixo"} da mídia`,
        `• ${dot(del.enabled)} **Menu de remover comentário** · ${del.enabled ? "ativo" : "desativado"}`,
      ].join("\n")
    )
  );

  // Canal
  const select = new ChannelSelectMenuBuilder()
    .setCustomId("pcfg_channel")
    .setPlaceholder("Canal de posts")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);
  if (cfg.channelId && guild.channels.cache.has(cfg.channelId)) {
    select.setDefaultChannels(cfg.channelId);
  }

  const config = new ContainerBuilder()
    .addTextDisplayComponents(
      text("### Canal de posts\n-# Um destino por painel; os posts sempre saem nele.")
    )
    .addActionRowComponents(new ActionRowBuilder().addComponents(select))
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text(`**Remover canal**\n-# Desliga os posts até você escolher outro canal.`)
        )
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId("pcfg_clear")
            .setLabel("Remover")
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!ready)
        )
    );

  // Botões do post: título à esquerda, restaurar no canto direito, seletor logo abaixo
  const buttonsPanel = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text(
            "### Botões do post\n-# Emoji, cor e posição de cada botão. Restaurar volta tudo ao padrão."
          )
        )
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId("pcfg_reset_all")
            .setEmoji({ ...ICO.reload })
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
    )
    .addTextDisplayComponents(
      text(`-# Linha de botões **${cfg.rowPosition === "above" ? "acima" : "abaixo"} da mídia** · use as setas para mover.`)
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("pcfg_rowpos:up")
          .setEmoji({ name: "up", id: "1576685975084732557" })
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(cfg.rowPosition === "above"),
        new ButtonBuilder()
          .setCustomId("pcfg_rowpos:down")
          .setEmoji({ name: "down", id: "1576685981011148913" })
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(cfg.rowPosition !== "above")
      )
    );

  // Menu de remover comentário: liga/desliga no canto, textos embaixo
  const delPanel = new ContainerBuilder()
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text(
            "### Menu de remover comentário\n-# Quem comentou vê um menu só para ele, na aba de comentários, para apagar o próprio comentário."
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
          `• **Texto do menu** · \`${clip(del.placeholder || DEFAULT_COMMENT_DELETE_PLACEHOLDER, 80)}\``,
          `• **Emoji** · ${del.emoji ? emojiMarkup(resolveEmoji(del.emoji)).trim() : "nenhum"}`,
          `• **Texto acima do menu** · \`${clip(
            (del.text || DEFAULT_COMMENT_DELETE_TEXT).replace(/`/g, "'").replace(/\s+/g, " "),
            100
          )}\``,
        ].join("\n")
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("pcfg_cdel_edit")
          .setLabel("Personalizar")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId("pcfg_cdel_reset")
          .setLabel("Restaurar")
          .setStyle(ButtonStyle.Secondary)
      )
    );

  const info = new ContainerBuilder().addTextDisplayComponents(
    text(
      [
        "### Como funciona",
        "-# O bot reposta fotos e vídeos via webhook com o nome e a foto de quem enviou, com botões de curtir, comentar e excluir.",
        "-# Precisa de Gerenciar Webhooks, Gerenciar Mensagens e Anexar Arquivos no canal.",
      ].join("\n")
    )
  );

  const nav = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("back_comunidade").setLabel("Voltar").setStyle(ButtonStyle.Secondary)
  );

  return [header, state, config, buttonsPanel, delPanel, info, nav];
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
