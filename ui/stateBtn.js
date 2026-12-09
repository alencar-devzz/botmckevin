// Emojis on4 / off4 dos botões de ligar/desligar (os mesmos do toggle dos outros sistemas do /menu).
// Em vez de escrever "Microfone: Sim" / "Microfone: Não" no rótulo, o botão mostra só o nome e o emoji do estado.
const ON_EMOJI = { name: "on4", id: "1579996428456034514" };
const OFF_EMOJI = { name: "off4", id: "1579996465475100862" };

// button = ButtonBuilder · on = estado atual (true = ligado)
function stateBtn(button, on) {
  return button.setEmoji(on ? { ...ON_EMOJI } : { ...OFF_EMOJI });
}

module.exports = { ON_EMOJI, OFF_EMOJI, stateBtn };
