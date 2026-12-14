const fs = require("node:fs");
const XLSX = require("../server/node_modules/xlsx");

try {
  const workbook = XLSX.read(fs.readFileSync(0), { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error("El archivo no contiene una hoja de inventario.");
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
  process.stdout.write(JSON.stringify(rows));
} catch (error) {
  console.error(`No se pudo leer el informe XLS: ${error.message}`);
  process.exitCode = 1;
}
