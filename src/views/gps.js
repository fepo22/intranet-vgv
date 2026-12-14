import { badge, pageHeading, notice } from "../components/ui.js";

export function renderGps() {
  return `
    ${pageHeading("Sección futura · Sin conexión", "Seguimiento GPS", "Vista de referencia para validar el espacio visual; no hay telemetría real.")}
    ${notice("Integración no implementada", "No se ha conectado con Location World ni Entel. La relación entre Entel, Location World y VGV y el proveedor contratado requieren confirmación.", "warning")}
    <div class="gps-grid">
      <section class="panel gps-map-panel">
        <div class="section-header"><div><h2>Vista de recorrido</h2><p>Gráfico abstracto; no representa ubicaciones reales.</p></div>${badge("Sin telemetría", "neutral")}</div>
        <div class="mock-map" aria-label="Mapa ilustrativo sin datos geográficos">
          <div class="map-grid"></div>
          <svg class="map-roads" viewBox="0 0 760 390" preserveAspectRatio="none" aria-hidden="true">
            <path d="M-20 305 C90 260 155 330 260 250 S420 200 510 130 660 95 790 35"/>
            <path d="M55 -20 C110 65 150 100 122 185 S190 300 255 420"/>
            <path d="M345 -20 C335 80 385 105 375 175 S330 280 408 420"/>
            <path d="M565 -20 C520 60 600 135 565 215 S590 320 680 420"/>
            <path d="M-10 110 C120 135 170 90 280 110 S450 155 580 105 720 125 790 160"/>
          </svg>
          <div class="map-route map-route--a"></div><div class="map-route map-route--b"></div>
          <div class="map-place map-place--a"><i></i><span>Punto demo 01</span></div>
          <div class="map-place map-place--b"><i></i><span>Punto demo 02</span></div>
          <div class="map-pin"><span>V</span></div>
          <div class="map-caption">Ilustración · sin coordenadas ni dispositivo asociado</div>
        </div>
      </section>
      <section class="panel gps-status-panel">
        <div class="section-header"><div><h2>Estado del proveedor</h2><p>Información de integración futura.</p></div></div>
        <div class="gps-status"><span class="gps-status__icon">⌁</span><div><strong>No conectado</strong><small>La pantalla no realiza consultas.</small></div></div>
        <div class="gps-facts">
          <div><small>Proveedor contratado</small><strong>Pendiente de confirmar</strong></div>
          <div><small>Relación</small><strong>Entel · Location World · VGV</strong></div>
          <div><small>Dispositivos / IMEI</small><strong>Sin datos reales</strong></div>
          <div><small>Última ubicación</small><strong>Sin telemetría</strong></div>
        </div>
        <div class="gps-rule"><strong>Principio funcional</strong><p>GPS puede informar movimiento/ubicación y servir de señal para “en ruta”. No crea planificaciones, no altera recorridos o recursos y no cierra recorridos.</p></div>
      </section>
    </div>
    <section class="panel api-reference">
      <div class="section-header"><div><h2>Antecedente técnico compartido</h2><p>No implica selección de proveedor ni autorización de conexión.</p></div>${badge("Solo referencia", "warning")}</div>
      <div class="api-reference__grid">
        <div><small>Documento</small><strong>LW Fleet &amp; CarSync Customer API v1</strong></div>
        <div><small>Formato</small><strong>OpenAPI 3.0</strong></div>
        <div><small>Base URL documentada</small><strong>https://customer-api.location-world.com</strong></div>
        <div><small>Especificación</small><strong>/docs/v1/swagger.json</strong></div>
        <div><small>Límite informado</small><strong>2 solicitudes por segundo</strong></div>
      </div>
      <p class="form-note">La referencia menciona sesiones, usuarios/dispositivos, ubicación/posiciones, viajes, odómetro, alertas e IMEI. Este prototipo no contiene endpoints, credenciales ni consultas.</p>
    </section>
  `;
}
