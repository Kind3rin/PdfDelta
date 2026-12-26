const { startStaticServer } = require('../verify-local.js');

startStaticServer(Number(process.env.PORT ?? 4173)).then(({ origin }) => {
  console.log(`PdfDelta • ${origin}`);
}).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
