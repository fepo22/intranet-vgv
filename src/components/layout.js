import { escapeHtml } from "./ui.js";
import { getState } from "../data/store.js";

const iconPaths = {
  dashboard: '<path d="M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  truck: '<path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z"/><circle cx="7.5" cy="19" r="2"/><circle cx="17.5" cy="19" r="2"/>',
  driver: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0M19 8h3m-1.5-1.5v3"/>',
  request: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
  check: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h4a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3"/>',
  guide: '<path d="M4 5h16v14H4z"/><path d="M8 9h8M8 13h8M8 16h4"/>',
  plan: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14l2 2 5-5"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  alert: '<path d="M10 3h4l7 18H3z"/><path d="M12 9v5m0 3h.01"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/>',
  gps: '<path d="M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h8v18M2 21h14M15 7h2l3 3v8a2 2 0 0 1-4 0v-5l-3-3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>'
};

export function icon(name, className = "") {
  return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.request}</svg>`;
}

const defaultNavigation = [
  { section: "Visión general", items: [{ id: "dashboard", label: "Dashboard", code: "M", icon: "dashboard" }] },
  { section: "Gestión", items: [
    { id: "users", label: "Usuarios y roles", code: "A", icon: "users" },
    { id: "vehicles", label: "Vehículos", code: "B", icon: "truck" },
    { id: "drivers", label: "Conductores", code: "C", icon: "driver" }
  ] },
  { section: "Control", items: [
    { id: "control-dashboard", label: "Dashboard de control", code: "DCN", icon: "dashboard" },
    { id: "maintenance", label: "Mantenciones y reparaciones", code: "O", icon: "wrench" },
    { id: "audit", label: "Historial y auditoría", code: "N", icon: "history" },
    { id: "gps", label: "GPS", code: "GPS", icon: "gps" }
  ] },
  { section: "Comercial", items: [
    { id: "commercial-management", label: "Gerencia comercial", code: "GC", icon: "dashboard" },
    { id: "commercial-dashboard", label: "Dashboard Comercial", code: "DC", icon: "dashboard" },
    { id: "commercial-requests", label: "Solicitudes comerciales", code: "D", icon: "request" }
  ] },
  { section: "Abastecimiento", items: [
    { id: "supply-dashboard", label: "Dashboard Abastecimiento", code: "DA", icon: "dashboard" },
    { id: "inventory", label: "Inventario por bodega", code: "INV", icon: "guide" },
    { id: "supply-requests", label: "Solicitudes de abastecimiento", code: "AB", icon: "request" }
  ] },
  { section: "Logística", items: [
    { id: "planning-inbox", label: "Solicitudes pendientes de planificación", code: "LOG", icon: "check" }
  ] },
  { section: "Operación", items: [
    { id: "validation", label: "Validación logística", code: "E", icon: "check" },
    { id: "assignments", label: "Recursos", code: "F", icon: "truck" },
    { id: "stops", label: "Puntos del recorrido", code: "G", icon: "route" },
    { id: "guides", label: "Guías de despacho", code: "H", icon: "guide" },
    { id: "plans", label: "Planificaciones", code: "I", icon: "plan" }
  ] },
  { section: "Ejecución", items: [
    { id: "driver", label: "Vista conductor", code: "J", icon: "phone" },
    { id: "deliveries", label: "Entregas y revisión", code: "K", icon: "check" },
    { id: "incidents", label: "Incidencias", code: "L", icon: "alert" }
  ] }
];

export function routesForRole(role) {
  const ids = defaultNavigation.flatMap((group) => group.items.map((item) => item.id));
  if (role === "Gerencia") return new Set(ids);
  if (role === "Comercial") return new Set(["commercial-dashboard", "commercial-requests"]);
  if (role === "Gerencia Comercial") return new Set(["commercial-management", "commercial-dashboard", "commercial-requests", "inventory", "users"]);
  if (role === "Abastecimiento") return new Set(["supply-dashboard", "inventory", "supply-requests"]);
  if (role === "Logística") return new Set(["vehicles", "drivers", "planning-inbox", "validation", "assignments", "stops", "guides", "plans", "deliveries", "incidents"]);
  if (role === "Facturación") return new Set(["guides", "plans"]);
  if (role === "Conductor") return new Set(["driver", "deliveries"]);
  if (role === "Administrativo") {
    // Con cartera comercial asignada, también gestiona las NV y solicitudes de esos comerciales.
    const commercial = getState().portfolioSellers.length ? ["commercial-dashboard", "commercial-requests"] : [];
    return new Set(["users", "vehicles", "drivers", "control-dashboard", "maintenance", "audit", "gps", ...commercial]);
  }
  return new Set();
}

const ORDER_KEY = "apptms.navOrder";
const readOrder = () => {
  try {
    return JSON.parse(localStorage.getItem(ORDER_KEY)) || {};
  } catch {
    return {};
  }
};
const sortBy = (list, order, key) => {
  if (!Array.isArray(order)) return list;
  const rank = (value) => (order.includes(key(value)) ? order.indexOf(key(value)) : order.length);
  return [...list].sort((a, b) => rank(a) - rank(b));
};

// Aplica el orden guardado por el usuario; elementos nuevos del código quedan al final.
function getNavigation() {
  const order = readOrder();
  return sortBy(defaultNavigation, order.groups, (group) => group.section).map((group) => ({
    ...group,
    items: sortBy(group.items, order.items?.[group.section], (item) => item.id)
  }));
}

// Mueve un grupo o un ítem (dentro de su grupo) para dejarlo antes del destino.
export function moveNavItem({ type, from, to, group }) {
  if (!from || !to || from === to) return;
  const order = readOrder();
  const current = getNavigation();
  if (type === "group") {
    const list = current.map((entry) => entry.section).filter((name) => name !== from);
    list.splice(list.indexOf(to), 0, from);
    order.groups = list;
  } else {
    const items = current.find((entry) => entry.section === group)?.items.map((item) => item.id);
    if (!items || !items.includes(to)) return;
    const list = items.filter((id) => id !== from);
    list.splice(list.indexOf(to), 0, from);
    order.items = { ...order.items, [group]: list };
  }
  localStorage.setItem(ORDER_KEY, JSON.stringify(order));
}

export function resetNavOrder() {
  localStorage.removeItem(ORDER_KEY);
}
const collapsedGroups = new Set();
export function toggleNavGroup(section) {
  if (collapsedGroups.has(section)) collapsedGroups.delete(section);
  else collapsedGroups.add(section);
}

export function renderShell(route, content, toast = "", adminUsername = "", activeRole = "Gerencia", roleLabel = activeRole) {
  let navigation = getNavigation();
  const allowedRoutes = routesForRole(activeRole);
  navigation = navigation
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => allowedRoutes.has(item.id)),
    }))
    .filter((group) => group.items.length);
  const nav = navigation.map((group) => {
    const hasActive = group.items.some((item) => item.id === route);
    const collapsed = collapsedGroups.has(group.section) && !hasActive;
    const groupId = `nav-group-${group.section.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
    return `
    <div class="nav-group ${collapsed ? "is-collapsed" : ""}" data-drop-group="${escapeHtml(group.section)}">
      <button class="nav-group__label" type="button" draggable="true" data-drag-group="${escapeHtml(group.section)}" data-nav-toggle="${escapeHtml(group.section)}" aria-expanded="${collapsed ? "false" : "true"}" aria-controls="${groupId}"><span>${escapeHtml(group.section)}</span><span class="nav-group__chevron">⌄</span></button>
      <div class="nav-group__items" id="${groupId}">
      ${group.items.map((item) => `
        <button class="nav-link ${route === item.id ? "is-active" : ""}" type="button" draggable="true" data-drag-item="${item.id}" data-item-group="${escapeHtml(group.section)}" data-route="${item.id}">
          ${icon(item.icon)}
          <span>${escapeHtml(item.label)}</span>
          ${item.code === "EN PROCESO" ? '<span class="nav-future">En proceso</span>' : `<span class="nav-code">${item.code}</span>`}
        </button>
      `).join("")}
      </div>
    </div>
  `;
  }).join("");

  const initials = adminUsername
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "AD";

  return `
    <a class="skip-link" href="#main-content">Saltar al contenido</a>
    <div class="app-shell">
      <div class="sidebar-backdrop" data-action="close-sidebar"></div>
      <aside class="sidebar" id="sidebar">
        <div class="brand">
          <div class="brand__mark"><span>V</span><span>G</span><span>V</span></div>
          <div class="brand__text"><strong>Intranet VGV</strong><small>Operacional</small></div>
          <button class="icon-button sidebar-close" type="button" data-action="close-sidebar" aria-label="Cerrar menú">${icon("menu")}</button>
        </div>
        <div class="workspace-chip"><span class="status-dot"></span><span>Entorno operativo</span></div>
        <nav class="main-nav" aria-label="Navegación principal">${nav}</nav>
        <div class="sidebar-footer">
          <div class="workspace-note"><span>i</span><p>Operación VGV.<br>Inventario, NV y OC: informes de Compudata importados en MySQL VGV.<br>Sin conexión directa a Compudata.</p></div>
          <button class="nav-reset" type="button" data-action="reset-nav-order" title="Restablecer el orden del menú">Restablecer orden del menú</button><div class="sidebar-version">Intranet VGV <span>v1.0</span></div>
        </div>
      </aside>

      <div class="main-column">
        <header class="topbar">
          <div class="topbar__left">
            <button class="icon-button menu-toggle" type="button" data-action="toggle-sidebar" aria-label="Abrir navegación">${icon("menu")}</button>
            <div class="breadcrumb"><span>Intranet VGV</span><b>/</b><strong>${escapeHtml(navigation.flatMap((group) => group.items).find((item) => item.id === route)?.label || "Dashboard")}</strong></div>
          </div>
          <div class="topbar__right">
            <div class="topbar-divider"></div>
            <div class="user-chip">
              <div class="avatar">${escapeHtml(initials)}</div>
              <div class="user-chip__text"><strong>${escapeHtml(adminUsername || "Administrador")}</strong><small>${escapeHtml(roleLabel)}</small></div>
            </div>
            <button type="button" class="button button--secondary button--small" data-action="change-own-password">Cambiar contraseña</button>
            <button type="button" class="button button--secondary button--small" data-action="logout">Cerrar sesión</button>
          </div>
        </header>
        <main class="main-content" id="main-content">${content}</main>
        <footer class="app-footer"><span>Intranet VGV</span><span>Sesión autenticada · Persistencia MySQL</span></footer>
      </div>
    </div>
    <div id="modal-root"></div>
    <div class="toast-region" aria-live="polite">${toast ? `<div class="toast">${escapeHtml(toast)}</div>` : ""}</div>
  `;
}
