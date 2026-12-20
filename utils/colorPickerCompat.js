const discord = require("discord.js");

// Compatibilidade do Color Picker (componente 28 do Discord, ainda em preview) com o discord.js:
//  1. Leitura: interaction.fields.getTextInputValue(id) passa a funcionar também para o seletor de cor.
//     Devolve "#RRGGBB" (ou "" se nada foi escolhido), então todo handler que lia o campo de hex continua igual.
//  2. Segurança: se o Discord recusar um modal por causa do seletor (400), o modal é reaberto com o campo de texto
//     de hex no lugar, para nenhuma configuração ficar sem como ser mudada.
const COLOR_PICKER = 28;
const TEXT_INPUT = 4;
const LABEL = 18;

const intToHex = (n) => (Number.isInteger(n) && n >= 0 && n <= 0xffffff ? `#${n.toString(16).padStart(6, "0").toUpperCase()}` : "");

const hasPicker = (json) => (json?.components ?? []).some((c) => c?.component?.type === COLOR_PICKER);

// Troca cada seletor de cor por um campo de texto de hexadecimal
function degrade(json) {
  return {
    ...json,
    components: json.components.map((c) => {
      if (c?.type !== LABEL || c.component?.type !== COLOR_PICKER) return c;
      const pick = c.component;
      return {
        ...c,
        component: {
          type: TEXT_INPUT,
          custom_id: pick.custom_id,
          style: 1,
          min_length: pick.required ? 4 : undefined,
          max_length: 7,
          required: Boolean(pick.required),
          placeholder: "#5865F2",
          ...(Number.isInteger(pick.default) ? { value: intToHex(pick.default) } : {}),
        },
      };
    }),
  };
}

let installed = false;
function install() {
  if (installed) return;
  installed = true;

  // 1) leitura
  const { ModalSubmitFields } = discord;
  const original = ModalSubmitFields.prototype.getTextInputValue;
  ModalSubmitFields.prototype.getTextInputValue = function getTextInputValue(customId) {
    const field = this.fields?.get(customId);
    if (field && field.type === COLOR_PICKER) return typeof field.value === "number" ? intToHex(field.value) : "";
    return original.call(this, customId);
  };

  // 2) reabre com campo de texto se o Discord recusar o seletor
  for (const exported of Object.values(discord)) {
    const proto = exported?.prototype;
    if (!proto || !Object.prototype.hasOwnProperty.call(proto, "showModal") || typeof proto.showModal !== "function") continue;
    const nativeShow = proto.showModal;
    proto.showModal = async function showModal(modal) {
      try {
        return await nativeShow.call(this, modal);
      } catch (err) {
        const json = typeof modal?.toJSON === "function" ? modal.toJSON() : modal;
        if (!hasPicker(json) || !(err?.status === 400 || err?.code === 50035)) throw err;
        console.warn("[COR] Discord recusou o seletor de cor; usando campo de texto HEX:", err?.message ?? err);
        return nativeShow.call(this, degrade(json));
      }
    };
  }
}

module.exports = { install, intToHex, degrade };
