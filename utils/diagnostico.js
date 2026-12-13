// Diagnóstico: mostra nos logs da Render o que chega no bot e o que fica sem resposta.
// Só registra; não muda o comportamento. Para desligar: DIAGNOSTICO=off nas variáveis de ambiente.
const LIMITE_MS = 5000;

function installDiagnostics(client) {
  if (process.env.DIAGNOSTICO === "off") return;

  client.on("interactionCreate", (interaction) => {
    if (interaction.isAutocomplete()) return;
    const nome = interaction.commandName ? `/${interaction.commandName}` : interaction.customId;
    console.log(`[DIAG] Interação recebida: ${nome} (chegou em ${Date.now() - interaction.createdTimestamp}ms)`);
    setTimeout(() => {
      if (!interaction.replied && !interaction.deferred) {
        console.warn(`[DIAG] SEM RESPOSTA após ${LIMITE_MS / 1000}s: ${nome}`);
      }
    }, LIMITE_MS).unref();
  });

  // Limite de requisições do Discord: o discord.js espera calado, e o bot parece travado
  client.rest.on("rateLimited", (info) => {
    console.warn(
      `[DIAG] Rate limit: ${info.method} ${info.route} · espera ${Math.ceil(info.retryAfter / 1000)}s · global: ${info.global}`,
    );
  });

  // Respostas de erro da API (usa a rota genérica, que não expõe tokens)
  client.rest.on("response", (request, response) => {
    if (response.status === 429 || response.status === 401 || response.status === 403 || response.status >= 500) {
      console.warn(`[DIAG] API respondeu ${response.status}: ${request.method} ${request.route}`);
    }
  });
}

module.exports = { installDiagnostics };
