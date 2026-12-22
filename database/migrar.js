// Cópia do banco para outro cluster (ex.: mudar de região) sem precisar de computador.
// Só roda se MONGO_URI_NOVO (e/ou MONGO_URI_LOGS_NOVO) existir nas variáveis da Render.
// Apenas LÊ o banco atual e grava no novo; rodar de novo não duplica nada.
const mongoose = require("mongoose");

const LOTE = 500;

async function copiar(origemUri, destinoUri, nome) {
  if (!origemUri || !destinoUri || origemUri === destinoUri) return;
  const origem = await mongoose.createConnection(origemUri).asPromise();
  let destino;
  try {
    destino = await mongoose.createConnection(destinoUri).asPromise();
    console.log(`[MIGRAR] ${nome}: copiando "${origem.db.databaseName}" para "${destino.db.databaseName}"`);
    if (origem.db.databaseName !== destino.db.databaseName) {
      throw new Error("o nome do banco (depois da barra no endereço) precisa ser igual nos dois");
    }
    let erros = 0;
    const colecoes = await origem.db.listCollections({}, { nameOnly: false }).toArray();
    for (const { name, type } of colecoes) {
      if (type !== "collection" || name.startsWith("system.")) continue;
      const de = origem.db.collection(name);
      const para = destino.db.collection(name);
      let lote = [];
      const gravar = async () => {
        if (lote.length) await para.bulkWrite(lote, { ordered: false });
        lote = [];
      };
      for await (const doc of de.find({}, { promoteValues: false })) {
        lote.push({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } });
        if (lote.length >= LOTE) await gravar();
      }
      await gravar();
      for (const { key, v, ns, background, ...opcoes } of await de.indexes()) {
        if (opcoes.name === "_id_") continue;
        await para.createIndex(key, opcoes).catch((err) => console.warn(`[MIGRAR] índice ${name}: ${err.message}`));
      }
      const [antes, depois] = [await de.countDocuments(), await para.countDocuments()];
      if (depois < antes) erros++;
      console.log(`[MIGRAR] ${name}: ${antes} no antigo, ${depois} no novo`);
    }
    console.log(erros ? `[MIGRAR] ${nome}: ${erros} coleção(ões) incompletas. NÃO troque o endereço.` : `[MIGRAR] ${nome}: CÓPIA CONCLUÍDA`);
  } finally {
    await Promise.allSettled([origem.close(), destino?.close()]);
  }
}

async function migrarSePedido() {
  const env = process.env;
  try {
    await copiar(env.MONGO_URI, env.MONGO_URI_NOVO, "banco principal");
    await copiar(env.MONGO_URI_LOGS, env.MONGO_URI_LOGS_NOVO, "banco de logs");
  } catch (err) {
    // falha na cópia não impede o bot de ligar com o banco antigo
    console.error("[MIGRAR] FALHOU:", err.message);
  }
}

module.exports = { migrarSePedido };
