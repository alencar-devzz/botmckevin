const { COLORS, parseHex } = require("./store");

// Paleta de cores do /mensagem (select "Cor da barra"). Cada cor é guardada como hexadecimal (#RRGGBB).
// As cores antigas (rosa, roxo, blurple... de COLORS) continuam funcionando em mensagens já salvas.
// O select tem no máximo 25 opções: "Sem cor" + 23 cores + "Outra cor".
const PALETTE = [
  { key: "pink", label: "Pink", hex: "#E84393" },
  { key: "rosaclaro", label: "Rosa claro", hex: "#FD79A8" },
  { key: "coral", label: "Coral", hex: "#FF7675" },
  { key: "vermelho", label: "Vermelho", hex: "#E74C3C" },
  { key: "vinho", label: "Vinho", hex: "#8B1E3F" },
  { key: "laranja", label: "Laranja", hex: "#E67E22" },
  { key: "dourado", label: "Dourado", hex: "#FDCB6E" },
  { key: "amarelo", label: "Amarelo", hex: "#F1C40F" },
  { key: "limao", label: "Limão", hex: "#A3CB38" },
  { key: "verde", label: "Verde", hex: "#2ECC71" },
  { key: "menta", label: "Menta", hex: "#55EFC4" },
  { key: "turquesa", label: "Turquesa", hex: "#1ABC9C" },
  { key: "ciano", label: "Ciano", hex: "#00CEC9" },
  { key: "azulceu", label: "Azul-céu", hex: "#74B9FF" },
  { key: "azul", label: "Azul", hex: "#3498DB" },
  { key: "marinho", label: "Azul-marinho", hex: "#0A3D91" },
  { key: "blurple", label: "Azul do Discord", hex: "#5865F2" },
  { key: "roxo", label: "Roxo", hex: "#8E44AD" },
  { key: "lilas", label: "Lilás", hex: "#A29BFE" },
  { key: "marrom", label: "Marrom", hex: "#8D6E63" },
  { key: "cinza", label: "Cinza", hex: "#95A5A6" },
  { key: "branco", label: "Branco", hex: "#FFFFFF" },
  { key: "preto", label: "Preto", hex: "#010101" },
];

// Emoji "palette" do próprio bot (o mesmo do atalho Aparência do /mensagem)
const PALETTE_EMOJI = { name: "palette", id: "1579377343821254716" };

const NONE = "none";
const CUSTOM = "custom"; // "Outra cor": abre o seletor de cor do Discord
const PREFIX = "p_"; // valor das opções da paleta (evita choque com as chaves antigas de COLORS)

// Valor de uma opção da paleta -> "#RRGGBB" (ou null se não for da paleta)
function paletteHex(value) {
  const key = String(value ?? "").startsWith(PREFIX) ? String(value).slice(PREFIX.length) : null;
  return PALETTE.find((c) => c.key === key)?.hex ?? null;
}

// Cor salva -> entrada da paleta (só quando é hexadecimal igual a uma cor da paleta)
function matchPalette(color) {
  if (!color || COLORS[color]) return null;
  const hex = parseHex(color);
  return hex ? (PALETTE.find((c) => c.hex === hex) ?? null) : null;
}

// Nome para mostrar nos painéis: nome da cor, ou o próprio #HEX se for uma cor fora da paleta
function paletteLabel(color) {
  if (!color) return "sem cor";
  if (COLORS[color]) return COLORS[color].label;
  return matchPalette(color)?.label ?? parseHex(color) ?? "sem cor";
}

// Cor salva -> inteiro 0xRRGGBB (para o seletor de cor mostrar a cor atual)
function colorInt(color) {
  if (!color) return null;
  if (COLORS[color]) return COLORS[color].value;
  const hex = parseHex(color);
  return hex ? parseInt(hex.slice(1), 16) : null;
}

// Inteiro do seletor -> "#RRGGBB"
function intToHex(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffff ? `#${value.toString(16).padStart(6, "0").toUpperCase()}` : null;
}

// Opções do select de cor. Cada uma mostra a bolinha colorida e o hexadecimal embaixo do nome.
function colorOptions(color) {
  const { emojiOf } = require("./colorEmojis"); // carregado aqui para não criar ciclo
  const picked = matchPalette(color);
  const isCustom = Boolean(color) && !COLORS[color] && Boolean(parseHex(color)) && !picked;
  const withEmoji = (key, option) => {
    const emoji = emojiOf(key);
    return emoji ? { ...option, emoji } : option;
  };

  return [
    withEmoji(NONE, { label: "Sem cor", description: "Sem barra de cor", value: NONE, default: !color }),
    ...PALETTE.map((c) => withEmoji(c.key, { label: c.label, description: c.hex, value: PREFIX + c.key, default: picked?.key === c.key })),
    { label: "Outra cor", description: "Escolha qualquer cor na paleta", value: CUSTOM, emoji: PALETTE_EMOJI, default: isCustom },
  ];
}

module.exports = { PALETTE, NONE, CUSTOM, PREFIX, paletteHex, matchPalette, paletteLabel, colorInt, intToHex, colorOptions };
