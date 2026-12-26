const PostConfig = require("../../database/models/PostConfig");

const TEMPLATES = ["container", "text"];
const MAX_FEEDS = 10;

const KEYS = ["like", "comment", "view", "delete"];
const STYLES = ["secondary", "primary", "success", "danger"];
const POSITIONS = ["top", "bottom"];

const DEFAULT_BUTTONS = {
  like: { emoji: null, style: "secondary", position: "bottom" },
  comment: { emoji: null, style: "secondary", position: "bottom" },
  view: { emoji: null, style: "secondary", position: "top" }, // canto direito, em cima da embed
  delete: { emoji: null, style: "secondary", position: "bottom" },
};
const DEFAULT_ORDER = ["like", "comment", "view", "delete"];
const DEFAULT_COMMENT_DELETE_PLACEHOLDER = "Remover meu comentário";
const DEFAULT_COMMENT_DELETE_TEXT = "Só você vê este menu, porque você comentou neste post.";

// Cache em memória: o evento de mensagens consulta isso a cada mensagem do servidor
const cache = new Map();

function sanitizeOrder(order) {
  const seen = [];
  for (const key of Array.isArray(order) ? order : []) {
    if (KEYS.includes(key) && !seen.includes(key)) seen.push(key);
  }
  for (const key of DEFAULT_ORDER) if (!seen.includes(key)) seen.push(key);
  return seen;
}

function toFeed(raw) {
  return {
    id: String(raw.id),
    name: String(raw.name || "Feed").trim().slice(0, 40) || "Feed",
    enabled: Boolean(raw.enabled),
    channelId: raw.channelId || null,
    moderationChannelId: raw.moderationChannelId || null,
    approval: Boolean(raw.approval),
    template: TEMPLATES.includes(raw.template) ? raw.template : "container",
    modRoleIds: Array.isArray(raw.modRoleIds) ? raw.modRoleIds.map(String).slice(0, 25) : [],
  };
}

function toConfig(doc) {
  const buttons = {};
  for (const key of KEYS) {
    const saved = doc?.buttons?.[key] ?? {};
    buttons[key] = {
      emoji: saved.emoji ?? DEFAULT_BUTTONS[key].emoji,
      style: STYLES.includes(saved.style) ? saved.style : DEFAULT_BUTTONS[key].style,
      position: POSITIONS.includes(saved.position) ? saved.position : DEFAULT_BUTTONS[key].position,
    };
  }

  // Só um botão cabe no topo (acessório da seção): se houver mais de um, o primeiro fica
  let topTaken = false;
  for (const key of KEYS) {
    if (buttons[key].position !== "top") continue;
    if (topTaken) buttons[key].position = "bottom";
    topTaken = true;
  }

  // Servidores antigos (um canal só) viram o "Feed principal" até o primeiro salvamento
  let feeds = [];
  if (Array.isArray(doc?.feeds)) feeds = doc.feeds.map(toFeed);
  else if (doc?.channelId) {
    feeds = [toFeed({ id: "main", name: "Feed principal", enabled: doc.enabled ?? true, channelId: doc.channelId })];
  }

  return {
    feeds,
    buttons,
    commentDelete: {
      enabled: doc?.commentDelete?.enabled ?? true,
      placeholder: doc?.commentDelete?.placeholder || null,
      text: doc?.commentDelete?.text || null,
      emoji: doc?.commentDelete?.emoji || null,
    },
    order: sanitizeOrder(doc?.order),
    rowPosition: doc?.rowPosition === "above" ? "above" : "below",
  };
}

async function getPostConfig(guildId) {
  if (cache.has(guildId)) return cache.get(guildId);
  const doc = await PostConfig.findOne({ guildId }).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, cfg);
  return cfg;
}

// patch aceita chaves com ponto (ex.: { "buttons.like.style": "success" })
async function updatePostConfig(guildId, patch) {
  const doc = await PostConfig.findOneAndUpdate(
    { guildId },
    { $set: patch },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, cfg);
  return cfg;
}

async function saveFeeds(guildId, feeds) {
  const doc = await PostConfig.findOneAndUpdate(
    { guildId },
    { $set: { feeds } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  ).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, cfg);
  return cfg;
}

const getFeed = (cfg, feedId) => cfg.feeds.find((feed) => feed.id === feedId) ?? null;

async function createFeed(guildId, name) {
  const cfg = await getPostConfig(guildId);
  if (cfg.feeds.length >= MAX_FEEDS) return null;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const feed = toFeed({ id, name, enabled: false });
  await saveFeeds(guildId, [...cfg.feeds, feed]);
  return feed;
}

async function updateFeed(guildId, feedId, patch) {
  const cfg = await getPostConfig(guildId);
  const feeds = cfg.feeds.map((feed) => (feed.id === feedId ? toFeed({ ...feed, ...patch }) : feed));
  return saveFeeds(guildId, feeds);
}

async function deleteFeed(guildId, feedId) {
  const cfg = await getPostConfig(guildId);
  return saveFeeds(guildId, cfg.feeds.filter((feed) => feed.id !== feedId));
}

// Volta campos ao padrão (ex.: ["buttons.like", "order"])
async function resetPostConfig(guildId, fields) {
  const unset = Object.fromEntries(fields.map((field) => [field, ""]));
  // Sem upsert/defaults: $unset em "buttons" conflitaria com os defaults inseridos
  const doc = await PostConfig.findOneAndUpdate({ guildId }, { $unset: unset }, { returnDocument: "after" }).lean();
  const cfg = toConfig(doc);
  cache.set(guildId, cfg);
  return cfg;
}

module.exports = {
  TEMPLATES,
  MAX_FEEDS,
  getFeed,
  createFeed,
  updateFeed,
  deleteFeed,
  KEYS,
  STYLES,
  POSITIONS,
  DEFAULT_BUTTONS,
  DEFAULT_ORDER,
  DEFAULT_COMMENT_DELETE_PLACEHOLDER,
  DEFAULT_COMMENT_DELETE_TEXT,
  getPostConfig,
  updatePostConfig,
  resetPostConfig,
};
