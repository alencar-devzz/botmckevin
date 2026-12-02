// Junta o texto da mensagem com o texto dos embeds. Bots de raid costumam mandar o link/spam dentro de
// embed (content vazio): sem isso o Anti-spam e o Anti-link enxergavam uma mensagem "vazia" e ignoravam.
function messageText(message) {
  const parts = [message.content ?? ""];
  for (const e of message.embeds ?? []) {
    parts.push(e.title, e.description, e.url, e.author?.name, e.author?.url, e.footer?.text);
    for (const f of e.fields ?? []) parts.push(f.name, f.value);
  }
  return parts.filter(Boolean).join("\n");
}
module.exports = { messageText };
