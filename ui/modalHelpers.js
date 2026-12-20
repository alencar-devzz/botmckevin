const {
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  LabelBuilder,
  FileUploadBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  RoleSelectMenuBuilder,
} = require("discord.js");

// Helpers para montar modais no formato novo (Labels): campo de texto, select e upload

const clip = (value, max) => String(value ?? "").slice(0, max);

function textLabel({
  id,
  label,
  description,
  style = TextInputStyle.Short,
  max,
  min,
  required = false,
  value,
  placeholder,
}) {
  const field = new TextInputBuilder()
    .setCustomId(id)
    .setStyle(style)
    .setRequired(required)
    .setMaxLength(max);
  if (min) field.setMinLength(min);
  if (placeholder) field.setPlaceholder(clip(placeholder, 100));
  if (value) field.setValue(clip(value, max));

  const wrapper = new LabelBuilder().setLabel(clip(label, 45)).setTextInputComponent(field);
  if (description) wrapper.setDescription(clip(description, 100));
  return wrapper;
}

function selectLabel({
  id,
  label,
  description,
  options,
  min = 1,
  max = 1,
  required = true,
  placeholder,
}) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(id)
    .setMinValues(min)
    .setMaxValues(max)
    .addOptions(options);
  if (placeholder) menu.setPlaceholder(placeholder);
  if (typeof menu.setRequired === "function") menu.setRequired(required);

  const wrapper = new LabelBuilder().setLabel(clip(label, 45)).setStringSelectMenuComponent(menu);
  if (description) wrapper.setDescription(clip(description, 100));
  return wrapper;
}

// Select de usuários dentro do modal (o Discord devolve só os IDs escolhidos)
function userSelectLabel({ id, label, description, min = 0, max = 25, required = false, placeholder }) {
  const menu = new UserSelectMenuBuilder().setCustomId(id).setMinValues(min).setMaxValues(max);
  if (placeholder) menu.setPlaceholder(clip(placeholder, 100));
  if (typeof menu.setRequired === "function") menu.setRequired(required);

  const wrapper = new LabelBuilder().setLabel(clip(label, 45)).setUserSelectMenuComponent(menu);
  if (description) wrapper.setDescription(clip(description, 100));
  return wrapper;
}

// Select de cargos dentro do modal (cai para um select comum se o discord.js não tiver o de cargos)
function roleSelectLabel({ id, label, description, guild, defaults = [], min = 0, max = 10, placeholder }) {
  const known = defaults.filter((roleId) => guild?.roles?.cache?.has(roleId));
  let wrapper;
  if (typeof LabelBuilder.prototype.setRoleSelectMenuComponent === "function") {
    const menu = new RoleSelectMenuBuilder().setCustomId(id).setMinValues(min).setMaxValues(max);
    if (placeholder) menu.setPlaceholder(clip(placeholder, 100));
    if (known.length) menu.setDefaultRoles(...known);
    if (typeof menu.setRequired === "function") menu.setRequired(false);
    wrapper = new LabelBuilder().setLabel(clip(label, 45)).setRoleSelectMenuComponent(menu);
  } else {
    const roles = [...(guild?.roles?.cache?.values() ?? [])]
      .filter((role) => !role.managed && role.id !== guild.id)
      .sort((a, b) => b.position - a.position)
      .slice(0, 25);
    const menu = new StringSelectMenuBuilder()
      .setCustomId(id)
      .setMinValues(min)
      .setMaxValues(Math.max(1, Math.min(max, roles.length || 1)))
      .addOptions(
        roles.length
          ? roles.map((role) => ({ label: clip(role.name, 100) || "Cargo", value: role.id, default: known.includes(role.id) }))
          : [{ label: "Nenhum cargo disponível", value: "none" }]
      );
    if (placeholder) menu.setPlaceholder(clip(placeholder, 100));
    if (typeof menu.setRequired === "function") menu.setRequired(false);
    wrapper = new LabelBuilder().setLabel(clip(label, 45)).setStringSelectMenuComponent(menu);
  }
  if (description) wrapper.setDescription(clip(description, 100));
  return wrapper;
}

function uploadLabel({ id, label, description, min = 0, max = 1, required = false }) {
  const upload = new FileUploadBuilder()
    .setCustomId(id)
    // O Discord rejeita campo obrigatório com min_values 0
    .setMinValues(required ? Math.max(1, min) : min)
    .setMaxValues(max)
    .setRequired(required);

  const wrapper = new LabelBuilder().setLabel(clip(label, 45)).setFileUploadComponent(upload);
  if (description) wrapper.setDescription(clip(description, 100));
  return wrapper;
}

// ---------- Color Picker (seletor de cor do Discord) ----------
// Substitui o campo de texto de cor em hexadecimal. É um componente novo (tipo 28, em preview) que o discord.js ainda não
// tem builder; por isso o Label sai como JSON, mas continua sendo um LabelBuilder e entra em modal(...) como qualquer outro.
// No submit, interaction.fields.getTextInputValue(id) devolve "#RRGGBB" (ou "" se nada foi escolhido) — veja utils/colorPickerCompat.js.
function colorToInt(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isInteger(value) && value >= 0 && value <= 0xffffff ? value : null;
  let hex = String(value).trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split("").map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(hex) ? parseInt(hex, 16) : null;
}

// value: cor atual ("#RRGGBB", "#RGB" ou número) que já vem marcada no seletor; sem value, começa sem cor escolhida
function colorPickerLabel({ id, label = "Cor", description = "Escolha qualquer cor na paleta.", value, required = false }) {
  const def = colorToInt(value);
  const json = {
    type: 18, // Label
    label: clip(label, 45),
    ...(description ? { description: clip(description, 100) } : {}),
    component: { type: 28, custom_id: id, required: Boolean(required), ...(def === null ? {} : { default: def }) },
  };
  const wrapper = new LabelBuilder()
    .setLabel(json.label)
    .setTextInputComponent(new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Short).setMaxLength(7));
  wrapper.toJSON = () => json;
  return wrapper;
}

function modal(customId, title, ...labels) {
  return new ModalBuilder().setCustomId(customId).setTitle(title).addLabelComponents(...labels);
}

module.exports = { clip, colorToInt, colorPickerLabel, textLabel, selectLabel, userSelectLabel, roleSelectLabel, uploadLabel, modal };
