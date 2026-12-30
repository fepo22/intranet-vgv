import { getState, canUploadFiles } from "../data/store.js";
import { isReportStale } from "../data/report-freshness.js";
import { button, dataTable, escapeHtml, notice, pageHeading, sectionHeader } from "../components/ui.js";

const PAGE_SIZE = 100;
const number = (value) => new Intl.NumberFormat("es-CL", { maximumFractionDigits: 6 }).format(value);
const date = (value) => value ? new Date(value).toLocaleString("es-CL") : "—";

export function getInventoryPage(items, { query = "", warehouse = "", page = 1 } = {}) {
  const search = query.trim().toLocaleLowerCase("es-CL");
  const rows = [];
  for (const [code, item] of Object.entries(items)) {
    if (search && !`${code} ${item.name}`.toLocaleLowerCase("es-CL").includes(search)) continue;
    if (warehouse && !Object.hasOwn(item.stock, warehouse)) continue;
    rows.push({ code, name: item.name, unit: item.unit, stock: item.stock });
  }
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.max(1, Math.min(Number.isInteger(page) ? page : 1, pages));
  return { rows: rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), total: rows.length, page: currentPage, pages };
}

export function renderInventory(filters = {}) {
  const stock = getState().stock;
  const heading = pageHeading("Inventario · Compudata", "Inventario por bodega", "Consulta del último informe importado en MySQL VGV. No reserva ni descuenta existencias.",
    `<div class="table-actions">${button("Actualizar", "refresh-stock", "primary")}
      ${canUploadFiles() ? `${button("Cargar archivo", "upload-stock", "secondary")}<input type="file" id="stock-file" accept=".csv,.xls,.xlsx" hidden>` : ""}</div>`);
  if (stock.status !== "ok") {
    return heading + notice(stock.status === "loading" ? "Cargando inventario" : "Inventario no disponible",
      stock.status === "loading" ? "Consultando la base de datos…" : stock.error, "warning");
  }
  const meta = stock.meta;
  const stale = isReportStale(meta);
  const warehouses = [...new Set(Object.values(stock.items).flatMap((item) => Object.keys(item.stock)))].sort();
  const result = getInventoryPage(stock.items, filters);
  const rows = result.rows.map((row) => `<tr>
    <td>${escapeHtml(row.code)}</td><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.unit || "—")}</td>
    ${warehouses.map((name) => `<td>${Object.hasOwn(row.stock, name) ? number(row.stock[name]) : "—"}</td>`).join("")}
  </tr>`);
  return `${heading}
    ${notice(stale ? "Exportación de inventario desactualizada" : "Inventario importado desde Compudata",
      `Informe: ${meta.sourceFile}. Fecha del archivo: ${date(meta.fileModified)}. Importado: ${date(meta.importedAt)}. Consultado: ${date(meta.readAt)}.`,
      stale ? "warning" : "success")}
    ${notice("Consulta de una copia, no stock en tiempo real", "Con la programación estándar, el extractor actualiza el inventario cada 4 horas en horario laboral. Actualizar esta vista no genera un informe nuevo en Compudata. Se conservan las cantidades negativas del origen.")}
    <section class="panel">
      ${sectionHeader("Existencias por producto y bodega", `${number(meta.itemCount)} productos · ${meta.warehouseCount} bodegas (${number(meta.rowCount)} registros). Mostrando ${number(result.total)} productos.`)}
      <form class="inventory-filters" data-form="inventory-filter">
        <label class="field"><span>Buscar por código o artículo</span><input type="search" name="query" value="${escapeHtml(filters.query || "")}" placeholder="Código o nombre del artículo"></label>
        <label class="field"><span>Con registro en bodega</span><select name="warehouse"><option value="">Todas las bodegas</option>${warehouses.map((name) => `<option value="${escapeHtml(name)}"${name === filters.warehouse ? " selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select></label>
        <button type="submit" class="button button--secondary">Buscar</button>
      </form>
      ${dataTable(["Código", "Artículo", "Unidad", ...warehouses], rows, "No hay productos para los filtros seleccionados.")}
      <div class="inventory-pagination" aria-label="Paginación del inventario">
        ${button("Anterior", "inventory-page", "secondary", `data-page="${result.page - 1}" ${result.page === 1 ? "disabled" : ""}`)}
        <span>Página ${result.page} de ${result.pages} · hasta ${PAGE_SIZE} productos por página</span>
        ${button("Siguiente", "inventory-page", "secondary", `data-page="${result.page + 1}" ${result.page === result.pages ? "disabled" : ""}`)}
      </div>
    </section>`;
}
