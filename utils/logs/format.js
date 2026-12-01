const { ChannelType, PermissionsBitField } = require("discord.js");

// Os logs não usam mais cor. O objeto continua exportado só para os arquivos antigos que ainda o importam.
const COLORS = { green: null, red: null, white: null };

const code = (value) => `\`${String(value ?? "").replaceAll("`", "'")}\``;

// <@id> `nome (id)`
const userChip = (user) => `<@${user.id}> ${code(`${user.username ?? user.id} (${user.id})`)}`;

// Quem fez a ação (entrada do registro de auditoria): chip da pessoa ou `Desconhecido`
const executorChip = (entry) => (entry?.executor ? userChip(entry.executor) : code("Desconhecido"));

// <#id> `nome`   (com id: <#id> `nome (id)`)
const channelChip = (channel, withId = false) =>
  `<#${channel.id}> ${code(withId ? `${channel.name} (${channel.id})` : channel.name)}`;

// Canal que já não existe: `#nome (id)`
const deletedChannelChip = (name, id) => code(`#${name} (${id})`);

// <@&id> `nome (id)`
const roleChip = (role) => `<@&${role.id}> ${code(`${role.name} (${role.id})`)}`;

// @cargo, @cargo, @cargo
const roleMentions = (roles) => [...roles].map((r) => `<@&${r.id ?? r}>`).join(", ");

// Horário do Discord: domingo, 29 de novembro de 2026 às 19:23
const stamp = (date, style = "F") => `<t:${Math.floor(new Date(date).getTime() / 1000)}:${style}>`;

// 1 minuto · 2 horas e 5 minutos · 3 dias
function humanDuration(ms) {
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const totalSeconds = Math.max(1, Math.round(ms / 1000));
  if (totalSeconds < 60) return plural(totalSeconds, "segundo", "segundos");
  const totalMinutes = Math.round(totalSeconds / 60);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts = [];
  if (days) parts.push(plural(days, "dia", "dias"));
  if (hours) parts.push(plural(hours, "hora", "horas"));
  if (minutes) parts.push(plural(minutes, "minuto", "minutos"));
  return parts.join(" e ");
}

// ---------- lista em markdown (o mesmo formato dos logs de referência) ----------
//   field("Tag", "`nome`")          ->  - **Tag:** `nome`
//   group("Usuário", [chip])        ->  - **Usuário:**
//                                         - chip
//   "texto solto"                   ->  - texto solto
const field = (label, value) => ({ label, value });
const group = (label, children) => ({ label, children: (children ?? []).filter(Boolean) });
//   block("Antes", codeBlock(x))    ->  **Antes:**            (fora da lista, com o bloco de código logo abaixo)
//                                       ```
//                                       x
//                                       ```
const block = (label, content) => ({ raw: `**${label}:**\n${content}` });

function listLines(nodes, depth = 0) {
  const pad = "  ".repeat(depth);
  const out = [];
  for (const node of nodes ?? []) {
    if (!node) continue;
    if (typeof node === "string") {
      out.push(`${pad}- ${node}`);
      continue;
    }
    if (node.raw !== undefined) {
      out.push(node.raw); // sem marcador: um bloco de código dentro de item de lista quebra no Discord
      continue;
    }
    const head = node.value !== undefined ? `**${node.label}:** ${node.value}` : `**${node.label}:**`;
    out.push(`${pad}- ${head}`);
    if (node.children?.length) out.push(...listLines(node.children, depth + 1));
  }
  return out;
}

// Junta a lista cortando em linha inteira (nunca no meio de um `código`) para caber no limite do Discord
function listText(nodes, max = 3000) {
  const lines = listLines(nodes);
  const out = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length + 1 > max) {
      out.push("- …");
      break;
    }
    out.push(line);
    size += line.length + 1;
  }
  return out.join("\n");
}

// Texto curto de uma linha só, para caber dentro de `código`
const inlineText = (value, max = 300) => {
  const clean = String(value ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

// ---------- formato antigo (ainda importado por alguns arquivos) ----------
// Usuário: @menção — `nome` (`id`)
const userBlock = (user, label = "Usuário") =>
  `**${label}:** <@${user.id}> — ${code(user.username)} (${code(user.id)})`;

// Usuário: @menção (nome)
const userBrief = (user, label = "Usuário") => `**${label}:** <@${user.id}> (${user.username})`;

const channelBlock = (channel, label = "Canal") =>
  `**${label}:** <#${channel.id}> — ${code(channel.name)} (${code(channel.id)})`;

function codeBlock(text, max = 800) {
  const clean = String(text ?? "").replaceAll("```", "'''");
  if (!clean.trim()) return "```\n(vazio)\n```";
  return `\`\`\`\n${clean.length > max ? `${clean.slice(0, max - 1)}…` : clean}\n\`\`\``;
}

// 02/11/2026 às 06:24:10 (horário de Brasília)
function formatDateTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("day")}/${get("month")}/${get("year")} às ${get("hour")}:${get("minute")}:${get("second")}`;
}

// 5d 17h 36m
function formatSpan(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  return `${d}d ${h}h ${m}m`;
}

const unix = (date) => Math.floor(new Date(date).getTime() / 1000);

const CHANNEL_TYPES = {
  [ChannelType.GuildText]: "Texto",
  [ChannelType.GuildVoice]: "Voz",
  [ChannelType.GuildCategory]: "Categoria",
  [ChannelType.GuildAnnouncement]: "Anúncios",
  [ChannelType.GuildStageVoice]: "Palco",
  [ChannelType.GuildForum]: "Fórum",
  [ChannelType.GuildMedia]: "Mídia",
  [ChannelType.PublicThread]: "Tópico",
  [ChannelType.PrivateThread]: "Tópico privado",
  [ChannelType.AnnouncementThread]: "Tópico de anúncios",
};
const channelTypeName = (type) => CHANNEL_TYPES[type] ?? "Outro";

const PERM_PT = {
  CreateInstantInvite: "Criar convite",
  KickMembers: "Expulsar membros",
  BanMembers: "Banir membros",
  Administrator: "Administrador",
  ManageChannels: "Gerenciar canais",
  ManageGuild: "Gerenciar servidor",
  AddReactions: "Adicionar reações",
  ViewAuditLog: "Ver registro de auditoria",
  PrioritySpeaker: "Voz prioritária",
  Stream: "Transmitir",
  ViewChannel: "Ver canal",
  SendMessages: "Enviar mensagens",
  SendTTSMessages: "Enviar mensagens TTS",
  ManageMessages: "Gerenciar mensagens",
  EmbedLinks: "Inserir links",
  AttachFiles: "Anexar arquivos",
  ReadMessageHistory: "Ver histórico de mensagens",
  MentionEveryone: "Mencionar everyone",
  UseExternalEmojis: "Usar emojis externos",
  ViewGuildInsights: "Ver análises do servidor",
  Connect: "Conectar",
  Speak: "Falar",
  MuteMembers: "Silenciar membros",
  DeafenMembers: "Ensurdecer membros",
  MoveMembers: "Mover membros",
  UseVAD: "Usar detecção de voz",
  ChangeNickname: "Alterar apelido",
  ManageNicknames: "Gerenciar apelidos",
  ManageRoles: "Gerenciar cargos",
  ManageWebhooks: "Gerenciar webhooks",
  ManageGuildExpressions: "Gerenciar expressões",
  UseApplicationCommands: "Usar comandos de apps",
  RequestToSpeak: "Pedir para falar",
  ManageEvents: "Gerenciar eventos",
  ManageThreads: "Gerenciar tópicos",
  CreatePublicThreads: "Criar tópicos públicos",
  CreatePrivateThreads: "Criar tópicos privados",
  UseExternalStickers: "Usar figurinhas externas",
  SendMessagesInThreads: "Enviar mensagens em tópicos",
  UseEmbeddedActivities: "Usar atividades",
  ModerateMembers: "Castigar membros",
  SendVoiceMessages: "Enviar mensagens de voz",
  SendPolls: "Criar enquetes",
  UseExternalApps: "Usar apps externos",
  UseSoundboard: "Usar soundboard",
  UseExternalSounds: "Usar sons externos",
  CreateEvents: "Criar eventos",
  CreateGuildExpressions: "Criar expressões",
  PinMessages: "Fixar mensagens",
  BypassSlowmode: "Ignorar modo lento",
};

const permName = (flag) => PERM_PT[flag] ?? flag.replace(/([a-z])([A-Z])/g, "$1 $2");

// Estado de uma permissão dentro de um overwrite de canal
function overwriteState(overwrite, bit) {
  if (!overwrite) return "Neutro";
  if (BigInt(overwrite.allow.bitfield) & bit) return "Permitido";
  if (BigInt(overwrite.deny.bitfield) & bit) return "Negado";
  return "Neutro";
}

// Diferenças de permissões entre dois canais, agrupadas por cargo/membro
function diffOverwrites(oldChannel, newChannel) {
  const before = oldChannel.permissionOverwrites.cache;
  const after = newChannel.permissionOverwrites.cache;
  const ids = new Set([...before.keys(), ...after.keys()]);
  const groups = [];

  for (const id of ids) {
    const o = before.get(id);
    const n = after.get(id);
    const lines = [];
    for (const [name, bit] of Object.entries(PermissionsBitField.Flags)) {
      const a = overwriteState(o, bit);
      const b = overwriteState(n, bit);
      if (a !== b) lines.push(`• ${code(permName(name))}: ${a} → ${b}`);
    }
    if (!lines.length) continue;

    const type = (n ?? o).type;
    const who = type === 0 ? `<@&${id}>` : `<@${id}>`; // @everyone é o cargo com o id do servidor
    groups.push({ who, lines });
  }
  return groups;
}

module.exports = {
  COLORS,
  code,
  userChip,
  executorChip,
  channelChip,
  deletedChannelChip,
  roleChip,
  roleMentions,
  stamp,
  humanDuration,
  field,
  group,
  block,
  listLines,
  listText,
  inlineText,
  userBlock,
  userBrief,
  channelBlock,
  codeBlock,
  formatDateTime,
  formatSpan,
  unix,
  channelTypeName,
  permName,
  diffOverwrites,
};
