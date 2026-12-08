// Emojis on3 / off3 dos botões de ligar/desligar (os mesmos do toggle dos outros sistemas do /menu).
// Em vez de escrever "Microfone: Sim" / "Microfone: Não" no rótulo, o botão mostra só o nome e o emoji do estado.
const ON_EMOJI = { name: "on3", id: "1576686157457264662" };
const OFF_EMOJI = { name: "off3", id: "1576686163555524619" };

// button = ButtonBuilder · on = estado atual (true = ligado)
function stateBtn(button, on) {
  return button.setEmoji(on ? { ...ON_EMOJI } : { ...OFF_EMOJI });
}

module.exports = { ON_EMOJI, OFF_EMOJI, stateBtn };
