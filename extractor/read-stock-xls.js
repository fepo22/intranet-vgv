const fs = require("node:fs");
const path = require("node:path");

// The Node backend moved to legacy/; prefer the extractor's own dependency.
function loadXlsx() {
  const candidates = [
    path.join(__dirname, "node_modules", "xlsx"),
    path.join(__dirname, "..", "legacy", "node-server", "node_modules", "xlsx"),
    path.join(__dirname, "..", "legacy", "node-server", "server", "node_modules", "xlsx"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return require(candidate);
  }
  throw new Error("Falta la dependencia xlsx. Ejecuta 'npm ci' (o 'npm install') en la carpeta extractor.");
}

try {
  const XLSX = loadXlsx();
  const workbook = XLSX.read(fs.readFileSync(0), { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error("El archivo no contiene una hoja de inventario.");
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
  process.stdout.write(JSON.stringify(rows));
} catch (error) {
  console.error(`No se pudo leer el informe XLS: ${error.message}`);
  process.exitCode = 1;
}
