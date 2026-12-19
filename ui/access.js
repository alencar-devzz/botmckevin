const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
} = require("discord.js");
const { crumbLine } = require("./breadcrumb");
const { addCollapsible } = require("../utils/collapsible");
const { ACCESS_SYSTEMS, SYSTEMS } = require("../utils/access");

// Tela "Acesso" (/menu > menu de três pontos): quem pode configurar cada sistema do /menu.
// Lista paginada (6 sistemas por página, no estilo das categorias do /menu): cada sistema é um item de seta que expande
// e mostra o resumo e o botão "Configurar acesso". O botão abre a tela do sistema com os selects de liberados e bloqueados.
// ids: acc_page:<página> · acc_open:<sistema>:<página> · acc_<campo>:<sistema>:<página> (selects)
const PAGE_SIZE = 6;

const EMOJI = {
  home: { name: "home", id: "1576686016629051475" },
  prev: { name: "left2", id: "1576686022643814480" },
  next: { name: "right2", id: "1576686028587012217" },
  open: { name: "settings2", id: "1579714999436185761" },
};

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3000));
const inRow = (...components) => new ActionRowBuilder().addComponents(...components);

const pageCount = () => Math.max(1, Math.ceil(ACCESS_SYSTEMS.length / PAGE_SIZE));
const clampPage = (page) => Math.min(Math.max(Number(page) || 0, 0), pageCount() - 1);
const pageOf = (key) => Math.floor(Math.max(0, ACCESS_SYSTEMS.findIndex((s) => s.key === key)) / PAGE_SIZE);

function roleSelect(customId, placeholder, guild, selected) {
  const select = new RoleSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25);
  const defaults = selected.filter((id) => guild.roles.cache.has(id)).slice(0, 25);
  if (defaults.length) select.setDefaultRoles(...defaults);
  return inRow(select);
}

function userSelect(customId, placeholder, selected) {
  const select = new UserSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25);
  if (selected.length) select.setDefaultUsers(...selected.slice(0, 25));
  return inRow(select);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function countText(roles, users) {
  const parts = [];
  if (roles.length) parts.push(plural(roles.length, "cargo", "cargos"));
  if (users.length) parts.push(plural(users.length, "pessoa", "pessoas"));
  return parts.length ? parts.join(" e ") : "ninguém";
}

// ---------- lista de sistemas (paginada) ----------
function buildAccessPanel(guild, cfg, page = 0) {
  const current = clampPage(page);
  const pages = pageCount();
  const slice = ACCESS_SYSTEMS.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const header = new ContainerBuilder()
    .addTextDisplayComponents(text(`### Acesso aos sistemas\n${crumbLine(["Acesso"])}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text(
        "-# Escolha, sistema por sistema, quem pode configurar mesmo sem ser administrador e quem fica bloqueado. Abra a seta e toque em **Configurar acesso**. Liberar alguém num sistema não libera os outros. O dono do servidor sempre pode, e os administradores também, a menos que estejam bloqueados naquele sistema."
      )
    );

  const list = new ContainerBuilder();
  addCollapsible(
    list,
    slice.map((system) => {
      const rules = cfg.systems[system.key];
      return {
        label: system.label,
        description: system.description,
        components: [
          text(
            `**Liberados:** ${countText(rules.allowRoles, rules.allowUsers)}\n**Bloqueados:** ${countText(rules.denyRoles, rules.denyUsers)}`
          ),
          inRow(
            new ButtonBuilder()
              .setCustomId(`acc_open:${system.key}:${current}`)
              .setLabel("Configurar acesso")
              .setEmoji({ ...EMOJI.open })
              .setStyle(ButtonStyle.Secondary)
          ),
        ],
      };
    })
  );

  // Mesma fileira das categorias do /menu: Home, anterior, página (desativado), próxima
  const nav = inRow(
    new ButtonBuilder().setCustomId("back_main").setEmoji({ ...EMOJI.home }).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`acc_page:${current - 1}`)
      .setEmoji({ ...EMOJI.prev })
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(current <= 0),
    new ButtonBuilder().setCustomId("acc_idx").setLabel(`${current + 1}/${pages}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`acc_page:${current + 1}`)
      .setEmoji({ ...EMOJI.next })
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(current >= pages - 1)
  );

  return [header, list, nav];
}

// ---------- tela de um sistema ----------
function buildAccessSystemPanel(guild, key, rules, page = pageOf(key)) {
  const label = SYSTEMS[key]?.label ?? key;
  const suffix = `:${key}:${clampPage(page)}`;

  const header = new ContainerBuilder()
    .addTextDisplayComponents(text(`### ${label}\n${crumbLine(["Acesso", label])}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text("-# Vale só para este sistema. Quem não está em nenhuma lista segue a permissão normal dele."));

  const allowed = new ContainerBuilder()
    .addTextDisplayComponents(text("### Liberados\n-# Podem configurar este sistema mesmo sem ser administradores."))
    .addTextDisplayComponents(text("**Cargos liberados**"))
    .addActionRowComponents(roleSelect(`acc_allowroles${suffix}`, "Selecione os cargos...", guild, rules.allowRoles))
    .addTextDisplayComponents(text("**Pessoas liberadas**"))
    .addActionRowComponents(userSelect(`acc_allowusers${suffix}`, "Selecione as pessoas...", rules.allowUsers));

  const blocked = new ContainerBuilder()
    .addTextDisplayComponents(text("### Bloqueados\n-# O bloqueio vale mais que as liberações e que o cargo de Administrador."))
    .addTextDisplayComponents(text("**Cargos bloqueados**"))
    .addActionRowComponents(roleSelect(`acc_denyroles${suffix}`, "Selecione os cargos...", guild, rules.denyRoles))
    .addTextDisplayComponents(text("**Pessoas bloqueadas**"))
    .addActionRowComponents(userSelect(`acc_denyusers${suffix}`, "Selecione as pessoas...", rules.denyUsers));

  const back = inRow(
    new ButtonBuilder().setCustomId(`acc_page:${clampPage(page)}`).setLabel("Voltar").setStyle(ButtonStyle.Secondary)
  );
  return [header, allowed, blocked, back];
}

module.exports = { buildAccessPanel, buildAccessSystemPanel, PAGE_SIZE };
