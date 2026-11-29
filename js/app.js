/* =========================================================
   EllaAlerta · app.js  (JavaScript unificado · arquitectura MPA)

   Un solo archivo para los 3 segmentos. Se carga en TODAS las
   pantallas y cada pantalla activa únicamente su propio código:
   la página se identifica por la carpeta y el nombre del archivo
   (p. ej. /estudiante/alerta.html → segmento "estudiante", página "alerta").
   Opcional: <body data-pagina="alerta"> fuerza el nombre de la página.

   ÍNDICE
     0. Núcleo y utilidades
     1. FUNCIONES GLOBALES (compartidas por los 3 segmentos)
        1.1 Almacenamiento   1.2 Toast        1.3 Modales y capas
        1.4 Menú lateral     1.5 Cerrar sesión
        1.6 Mapas (Leaflet)  1.7 Helpers de UI
     2. ESTUDIANTE
     3. RED DE APOYO
     4. SEGURIDAD
     5. PÚBLICO (login)
     6. ARRANQUE
========================================================= */
(function () {
  'use strict';

  /* =======================================================
     0. NÚCLEO Y UTILIDADES
  ======================================================= */
  const $ = (id) => document.getElementById(id);
  const qs = (sel, raiz) => (raiz || document).querySelector(sel);
  const qsa = (sel, raiz) => Array.from((raiz || document).querySelectorAll(sel));

  /* addEventListener tolerante: acepta un id o un elemento y no falla si no existe.
     Devuelve true si el elemento existía. */
  function on(destino, evento, fn, opciones) {
    const el = typeof destino === 'string' ? $(destino) : destino;
    if (!el) return false;
    el.addEventListener(evento, fn, opciones);
    return true;
  }

  /* Escapa texto antes de meterlo en innerHTML (nombres, teléfonos, etc.) */
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Marca solo un elemento del grupo con la clase indicada */
  const elegir = (nodos, clase, elegido) => nodos.forEach((n) => n.classList.toggle(clase, n === elegido));

  /* Iniciales de un nombre: "Rosa Quispe" → "RQ" */
  const iniciales = (n) => String(n).trim().split(/\s+/).slice(0, 2)
    .map((w) => (w[0] || '').toUpperCase()).join('');

  /* Contexto de la página actual (segmento + nombre de archivo) */
  const CTX = (() => {
    const partes = location.pathname.split('/').filter(Boolean).map((p) => {
      try { return decodeURIComponent(p); } catch (e) { return p; }
    });
    const ultimo = partes[partes.length - 1] || '';
    const esArchivo = /\.html?$/i.test(ultimo);
    const carpeta = (esArchivo ? partes[partes.length - 2] : ultimo) || '';
    const pagina = (document.body && document.body.dataset.pagina) ||
      (esArchivo ? ultimo.replace(/\.html?$/i, '') : 'index');
    const segmento = { 'estudiante': 'estudiante', 'red-confianza': 'red-apoyo', 'seguridad': 'seguridad' }[carpeta] || 'publico';
    return { pagina, carpeta, segmento, raiz: segmento === 'publico' ? '' : '../' };
  })();

  /* =======================================================
     1. FUNCIONES GLOBALES
  ======================================================= */

  /* ---------- 1.1 Almacenamiento (JSON seguro) ---------- */
  const CLAVES = {
    contactos: 'ellaAlertaContacts',        // (mismas claves que el JS original del estudiante)
    patron: 'ellaAlertaPattern',
    prefs: 'ellaAlertaPrefs',
    apoyoPerfil: 'ellaAlertaApoyoPerfil',
    apoyoEstado: 'ellaAlertaApoyoEstado',
    apoyoLlamadas: 'ellaAlertaApoyoLlamadas',
    segAtendidas: 'ellaAlertaSegAtendidas'
  };

  const Almacen = {
    leer(clave, sesion) {
      try {
        const txt = (sesion ? sessionStorage : localStorage).getItem(clave);
        return txt === null ? null : JSON.parse(txt);
      } catch (e) { return null; }
    },
    guardar(clave, valor, sesion) {
      try { (sesion ? sessionStorage : localStorage).setItem(clave, JSON.stringify(valor)); return true; }
      catch (e) { return false; }
    },
    borrar(clave, sesion) {
      try { (sesion ? sessionStorage : localStorage).removeItem(clave); } catch (e) { /* sin acceso */ }
    }
  };

  /* ---------- 1.2 Toast (notificación) ---------- */
  let temporizadorToast;
  function mostrarToast(mensaje, ms) {
    let t = $('notificacionGlobal');
    if (!t) {   // las páginas de Red de apoyo y Seguridad no lo traen: se crea al vuelo
      t = document.createElement('div');
      t.id = 'notificacionGlobal';
      t.className = 'notificacion';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      document.body.appendChild(t);
    }
    t.textContent = mensaje;
    t.classList.add('visible');
    clearTimeout(temporizadorToast);
    temporizadorToast = setTimeout(() => t.classList.remove('visible'), ms || 3200);
  }

  /* ---------- 1.3 Modales y capas (modal, calculadora camuflaje) ---------- */
  let focoPrevio = null;
  function abrirModal(id) {
    const m = $(id);
    if (!m) return;
    focoPrevio = document.activeElement;
    m.classList.add('abierto');
    const primero = qs('input, select, textarea, button, a[href]', m);
    if (primero) primero.focus();
  }
  function cerrarModal(id) {
    const m = $(id);
    if (!m) return;
    m.classList.remove('abierto');
    if (focoPrevio && typeof focoPrevio.focus === 'function') focoPrevio.focus();
  }
  /* Abre/cierra un modal con 2 botones (ids) */
  function enlazarModal(idAbrir, idCerrar, idModal) {
    on(idAbrir, 'click', () => abrirModal(idModal));
    on(idCerrar, 'click', () => cerrarModal(idModal));
  }
  /* Esc y clic en el fondo oscuro cierran cualquier modal/capa abierta */
  function iniciarCapas() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        qsa('.modal-fondo.abierto, .capa-camuflaje.abierto').forEach((c) => c.classList.remove('abierto'));
      }
    });
    document.addEventListener('click', (e) => {
      if (e.target.classList && e.target.classList.contains('modal-fondo')) e.target.classList.remove('abierto');
    });
  }

  /* ---------- 1.4 Menú lateral (botón de 3 líneas, solo móvil) ---------- */
  function iniciarMenu() {
    const entorno = qs('.entorno-estudiante');
    const boton = $('btnMenu');
    if (!entorno || !boton) return;                 // p. ej. entrenamiento.html no tiene menú
    const movil = window.matchMedia('(max-width: 900px)');
    const abrir = (visible) => {
      entorno.classList.toggle('menu-abierto', visible);
      boton.setAttribute('aria-expanded', String(visible));
    };
    abrir(false);
    boton.addEventListener('click', () => abrir(!entorno.classList.contains('menu-abierto')));
    on('fondoMenu', 'click', () => abrir(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') abrir(false); });
    if (movil.addEventListener) movil.addEventListener('change', () => abrir(false));
    else if (movil.addListener) movil.addListener(() => abrir(false));
  }

  /* ---------- 1.5 Cerrar sesión (los 3 segmentos) ---------- */
  /*function iniciarCerrarSesion() {
    const botones = qsa('#btnCerrarSesion, .cuenta-cerrar-sesion');
    botones.forEach((b) => {
      b.removeAttribute('onclick');                 // quita el onclick inline (apuntaba a inicio-sesion.html)
      b.addEventListener('click', () => {
        mostrarToast('Cerrando sesión...');
        [CLAVES.apoyoEstado, CLAVES.apoyoLlamadas, CLAVES.segAtendidas].forEach((k) => Almacen.borrar(k, true));
        setTimeout(() => { location.href = b.dataset.destino || (CTX.raiz + 'login.html'); }, 900);
      });
    });
  }*/
  /* ---------- 1.5 Cerrar sesión (los 3 segmentos) ---------- */
  function iniciarCerrarSesion() {
    const botones = qsa('#btnCerrarSesion, .cuenta-cerrar-sesion');
    botones.forEach((b) => {
      b.removeAttribute('onclick');                 // quita el onclick inline
      b.addEventListener('click', () => {
        mostrarToast('Cerrando sesión...');
        
        // 1. Limpiamos variables de estado de la interfaz
        [CLAVES.apoyoEstado, CLAVES.apoyoLlamadas, CLAVES.segAtendidas].forEach((k) => Almacen.borrar(k, true));
        
        // 2. ¡CORRECCIÓN! Borramos la sesión real para evitar el rebote de auth.js
        Almacen.borrar('ea_uid', true); 
        
        // 3. Redirigimos a la pantalla inicial (index.html)
        setTimeout(() => { location.href = b.dataset.destino || (CTX.raiz + 'index.html'); }, 900);
      });
    });
  }

  function crearMapa(idContenedor, centro, zoom) {
    if (!$(idContenedor)) return null;
    if (typeof L === 'undefined') {
      mostrarToast('No se pudo cargar el mapa. Revisa tu conexión.');
      return null;
    }
    const mapa = L.map(idContenedor).setView(centro, zoom);
    
    // NUEVO PROVEEDOR: Esri World Street Map (Estable, sin API Key y sin bloqueos)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: '&copy; Esri &mdash; Source: Esri, iPC, NAVTEQ, USGS, Intermap, METI, NRCAN, TomTom'
    }).addTo(mapa);
    
    return mapa;
  }
  /* Leaflet necesita recalcular el tamaño si el contenedor cambió/aparece tarde */
  const refrescarMapa = (mapa) => { if (mapa) setTimeout(() => mapa.invalidateSize(), 100); };

  /* ---------- 1.7 Helpers de UI ---------- */
  /* Vibración (respeta el interruptor de Configuración y Discreción) */
  function vibrar(ms) {
    const prefs = Almacen.leer(CLAVES.prefs) || {};
    if (prefs.vibracion === false) return;
    if (navigator.vibrate) navigator.vibrate(ms);
  }
  /* Botones de filtro: el activo es .btn-primario, el resto .btn-secundario */
  function marcarFiltroActivo(botones, activo) {
    botones.forEach((b) => {
      const es = b === activo;
      b.classList.toggle('btn-primario', es);
      b.classList.toggle('btn-secundario', !es);
      b.setAttribute('aria-pressed', String(es));
    });
  }
  /* Rellena "ranuras" (cápsulas) con una secuencia de teclas */
  function llenarRanuras(ranuras, secuencia, ajustarAncho) {
    ranuras.forEach((r, i) => {
      const t = secuencia[i] || '';
      r.textContent = t;
      r.classList.toggle('completada', !!t);
      if (ajustarAncho) {          // el HTML fija width:50px en línea para las vacías
        r.style.width = t ? 'auto' : '50px';
        r.style.padding = t ? '0 16px' : '';
      }
    });
  }


  /* =======================================================
     2. ESTUDIANTE
  ======================================================= */

  /* ---------- Datos y utilidades propias del estudiante ---------- */
  const CONTACTOS_BASE = [
    { id: 1, initial: 'M', name: 'Mamá (Mariana)', permission: 'Primera Respuesta', status: 'Activo', phone: '+51 999 112 233' },
    { id: 2, initial: 'Y', name: 'Kelly (Hermana)', permission: 'Alertas + Trayectos', status: 'Activo', phone: '+51 988 445 566' },
    { id: 3, initial: 'A', name: 'Araceli (Compañera)', permission: 'Solo Alertas', status: 'Pendiente', phone: '+51 977 889 900' }
  ];
  /* Solo usa los de ejemplo si nunca se guardó nada (una lista vacía es válida) */
  const cargarContactos = () => {
    const g = Almacen.leer(CLAVES.contactos);
    return Array.isArray(g) ? g : CONTACTOS_BASE.map((c) => ({ ...c }));
  };
  function actualizarInsigniaContactos() {
    const el = $('insigniaContactosLateral');
    const g = Almacen.leer(CLAVES.contactos);
    if (el && Array.isArray(g)) el.textContent = g.filter((c) => c.status === 'Activo').length;
  }
  function guardarContactos(lista) {
    Almacen.guardar(CLAVES.contactos, lista);
    actualizarInsigniaContactos();
  }

  /* ---------- Alerta SOS + modo camuflaje (alerta.html) ---------- */
  function iniciarAlerta() {
    const btn = $('btnSosMantener'), relleno = $('progresoMantenerRelleno'), estado = $('estadoSosMantener');
    if (!btn || !relleno || !estado) return;
    const cancelar = $('btnCancelarSosActivo');
    const HOLD_MS = 2000, TEXTO_REPOSO = 'Mantén presionado 2 seg';
    const tarjetas = qsa('.emergencia-tipo-tarjeta');
    const inicial = tarjetas.find((t) => t.classList.contains('seleccionada'));
    let emergencia = (inicial && inicial.dataset.emergency) || 'Acoso';
    let timer = null, inicio = 0, activada = false;

    const pintar = (pct, texto) => { relleno.style.width = pct + '%'; estado.textContent = texto; };

    tarjetas.forEach((t) => t.addEventListener('click', () => {
      elegir(tarjetas, 'seleccionada', t);
      emergencia = t.dataset.emergency;
      mostrarToast(`Tipo de emergencia seleccionado: ${emergencia}`);
    }));

    function empezar(e) {
      if (activada || timer) return;
      if (e.cancelable) e.preventDefault();
      btn.classList.add('manteniendo');
      inicio = Date.now();
      estado.textContent = 'Manteniendo... 2.0s';
      timer = setInterval(() => {
        const t = Date.now() - inicio;
        pintar(Math.min(t / HOLD_MS * 100, 100), `Manteniendo... ${Math.max((HOLD_MS - t) / 1000, 0).toFixed(1)}s`);
        if (t >= HOLD_MS) {
          clearInterval(timer);
          timer = null;
          activada = true;
          btn.classList.remove('manteniendo');
          btn.classList.add('activada');
          pintar(100, `🚨 ALERTA ACTIVA (${emergencia}) · GPS ENVIADO`);
          if (cancelar) cancelar.style.display = 'inline-flex';
          vibrar([200, 100, 200]);
          mostrarToast(`🚨 Alerta SOS (${emergencia}) enviada a Seguridad UPC y Red de Confianza`);
        }
      }, 40);
    }
    function soltar() {
      if (activada || !timer) return;
      clearInterval(timer);
      timer = null;
      btn.classList.remove('manteniendo');
      pintar(0, TEXTO_REPOSO);
    }
    btn.addEventListener('mousedown', empezar);
    btn.addEventListener('touchstart', empezar, { passive: false });
    window.addEventListener('mouseup', soltar);
    window.addEventListener('touchend', soltar);
    window.addEventListener('touchcancel', soltar);
    // Teclado (Espacio / Enter mantenidos): el SOS también debe poder activarse sin ratón
    btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) empezar(e); });
    btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') soltar(); });
    btn.addEventListener('blur', soltar);

    on(cancelar, 'click', () => {
      activada = false;
      btn.classList.remove('activada');
      pintar(0, TEXTO_REPOSO);
      cancelar.style.display = 'none';
      mostrarToast('Alerta SOS cancelada');
    });

    /* Modo Camuflaje (calculadora). Esc lo cierra desde iniciarCapas() */
    const capa = $('capaCamuflaje'), pantalla = $('pantallaCalculadora');
    on('btnActivarCamuflaje', 'click', () => { if (capa) capa.classList.add('abierto'); });
    on('btnSalirCamuflaje', 'click', () => { if (capa) capa.classList.remove('abierto'); });

    let expr = '';
    const evaluar = (e) => {
      if (!e) return '0';
      if (!/^[\d+\-*/.]+$/.test(e)) return '';                       // solo dígitos y operadores
      try {
        const r = Function('"use strict"; return (' + e + ')')();
        return Number.isFinite(r) ? String(+r.toFixed(10)) : 'Error';
      } catch (err) { return ''; }
    };
    qsa('.calc-tecla').forEach((k) => k.addEventListener('click', () => {
      const v = k.dataset.val;
      if (expr === 'Error') expr = '';
      if (v === 'C') expr = '';
      else if (v === '=') expr = evaluar(expr);
      else if (v !== '±' && v !== '%') expr += v;
      if (pantalla) pantalla.textContent = expr || '0';
    }));
  }

  /* ---------- Rutas y trayecto seguro (rutas.html) ---------- */
  function iniciarRutas() {
    const iluminada = $('opcionIluminada'), corta = $('opcionCorta');
    const inputDestino = $('entradaDestino');
    const listaSugerencias = $('listaSugerenciasDestino');
    const listaPuntosHTML = $('listaPuntosSeguros');
    
    if (!iluminada || !corta) return;

    let trayectoActivo = false;
    let mapaEstudiante = null;
    let trazoRutaActual = null;
    let marcadorDestino = null;
    let rutasActuales = { corta: null, iluminada: null };
    let timerBusqueda;
    let capaMarcadoresSeguros = null; // Grupo para limpiar marcadores previos
    let destinoSeleccionado = false;  // Evita clics en tarjetas sin destino

    const origen = [-12.0768, -77.0935]; // UPC San Miguel

    // Utilidad: Crear iconos de Leaflet
    const crearIcono = (clase, svg) => L.divIcon({ 
        className: `marcador-personalizado ${clase}`, html: svg, iconSize: [32, 32], iconAnchor: [16, 16] 
    });

    // 1. Inicializar Mapa (Estado Limpio)
    if ($('mapa-rutas-estudiante')) {
        mapaEstudiante = crearMapa('mapa-rutas-estudiante', origen, 16);
        
        const svgOrigen = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path></svg>`;
        L.marker(origen, { icon: crearIcono('marcador-origen', svgOrigen) }).addTo(mapaEstudiante).bindPopup("<b>UPC San Miguel</b>");
        
        capaMarcadoresSeguros = L.layerGroup().addTo(mapaEstudiante);

        // Cargar Puntos Seguros del Origen al abrir la app
        cargarPuntosSeguros(origen[0], origen[1]);
    }

    // 2. Consulta a Overpass API (Puntos Seguros Dinámicos)
    async function cargarPuntosSeguros(lat, lng) {
        if (!listaPuntosHTML || !mapaEstudiante) return;
        
        // Indicador de carga
        listaPuntosHTML.innerHTML = '<p style="font-size: 0.85rem; color: var(--color-texto-secundario);">Buscando lugares seguros cercanos (1km)...</p>';
        capaMarcadoresSeguros.clearLayers();

        try {
            // Consulta Overpass QL: Comisarías, Hospitales, Clínicas o Farmacias en radio de 1000m
            const query = `[out:json][timeout:10];(node["amenity"~"police|hospital|clinic|pharmacy"](around:1000,${lat},${lng}););out 4;`;
            const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
            
            const resp = await fetch(url);
            const data = await resp.json();

            listaPuntosHTML.innerHTML = '';

            if (!data.elements || data.elements.length === 0) {
                listaPuntosHTML.innerHTML = '<p style="font-size: 0.85rem; color: var(--color-texto-secundario);">No se encontraron puntos seguros reportados en esta zona.</p>';
                return;
            }

            // Procesar y ordenar resultados por distancia real
            const lugares = data.elements.map(nodo => {
                const distanciaMetros = mapaEstudiante.distance([lat, lng], [nodo.lat, nodo.lon]);
                return {
                    id: nodo.tags.name || 'Establecimiento Seguro',
                    lat: nodo.lat,
                    lng: nodo.lon,
                    tipo: nodo.tags.amenity === 'police' ? 'policia' : (nodo.tags.amenity === 'pharmacy' ? 'comercial' : 'salud'),
                    distancia: Math.round(distanciaMetros)
                };
            }).sort((a, b) => a.distancia - b.distancia);

            // Renderizar HTML y Marcadores
            const marcadoresInteractivos = {};

            lugares.forEach(p => {
                const esComercial = p.tipo === 'comercial';
                const claseIcono = esComercial ? 'aviso' : 'exito';
                const claseMarcador = esComercial ? 'marcador-punto-comercial' : 'marcador-punto-seguro';
                const nombreMostrar = p.id === 'Establecimiento Seguro' ? (esComercial ? 'Farmacia / Botica' : 'Centro de Salud / Seguridad') : p.id;
                
                const svgLista = esComercial 
                    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 9l2-5h14l2 5"></path><path d="M4 9v11h16V9"></path></svg>`
                    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`;
                
                // 2.1 Agregar al HTML
                const div = document.createElement('div');
                div.className = 'lugar-seguro-fila';
                div.style.cursor = 'pointer';
                div.innerHTML = `
                    <div class="punto-seguro-info">
                        <div class="caja-icono aviso-icono ${claseIcono} punto-seguro-icono">${svgLista}</div>
                        <div>
                            <div class="lugar-titulo punto-seguro-nombre">${esc(nombreMostrar)}</div>
                            <div class="lugar-desc">A ${p.distancia} m de la ubicación</div>
                        </div>
                    </div>
                    <span class="estado-etiqueta ${esComercial ? 'registrada' : 'finalizada'}">${esComercial ? 'Comercio' : 'Oficial'}</span>
                `;
                
                // 2.2 Agregar al Mapa (Leaflet)
                const m = L.marker([p.lat, p.lng], { icon: crearIcono(claseMarcador, svgLista) })
                           .addTo(capaMarcadoresSeguros)
                           .bindPopup(`<b>${esc(nombreMostrar)}</b><br>A ${p.distancia} m.`);
                
                marcadoresInteractivos[nombreMostrar] = m;

                // Interacción lista -> mapa
                div.addEventListener('click', () => {
                    mapaEstudiante.flyTo([p.lat, p.lng], 18, { duration: 1.2 });
                    m.openPopup();
                });

                listaPuntosHTML.appendChild(div);
            });

        } catch (error) {
            console.error('Error en Overpass API:', error);
            listaPuntosHTML.innerHTML = '<p style="font-size: 0.85rem; color: var(--color-texto-secundario);">Error de conexión. Se conservan las referencias de seguridad locales.</p>';
        }
    }

    
    // 3. Consulta a OSRM para Rutas Reales (Con punto de desvío forzado)
    async function calcularRutasOSRM(destinoLat, destinoLng, nombreDestino) {
        try {
            const lon1 = origen[1], lat1 = origen[0];
            const lon2 = destinoLng, lat2 = destinoLat;

            const origenStr = `${lon1},${lat1}`;
            const destinoStr = `${lon2},${lat2}`;

            // Petición 1: Ruta Corta (Peatonal directa)
            const urlCorta = `https://router.project-osrm.org/route/v1/foot/${origenStr};${destinoStr}?geometries=geojson`;
            const respCorta = await fetch(urlCorta);
            const dataCorta = await respCorta.json();

            // --- TRUCO MATEMÁTICO PARA FORZAR EL DESVÍO DE LA RUTA ILUMINADA ---
            // 1. Hallamos el punto medio exacto
            const midLon = (lon1 + lon2) / 2;
            const midLat = (lat1 + lat2) / 2;
            
            // 2. Calculamos la diferencia (el vector de la ruta)
            const dx = lon2 - lon1;
            const dy = lat2 - lat1;
            
            // 3. Invertimos X e Y para crear una línea perpendicular y la multiplicamos por 0.3 (el nivel de "curva")
            const offsetLon = -dy * 0.3;
            const offsetLat = dx * 0.3;

            // 4. Aplicamos el desvío al punto medio
            const wpLon = (midLon + offsetLon).toFixed(6);
            const wpLat = (midLat + offsetLat).toFixed(6);
            const waypointStr = `${wpLon},${wpLat}`;

            // Petición 2: Vehicular forzando que pase por el "waypoint" (desvío)
            const urlIlu = `https://router.project-osrm.org/route/v1/driving/${origenStr};${waypointStr};${destinoStr}?geometries=geojson`;
            const respIlu = await fetch(urlIlu);
            const dataIlu = await respIlu.json();

            if (dataCorta.code === 'Ok' && dataIlu.code === 'Ok') {
                const rutaPrincipal = dataCorta.routes[0];
                const rutaAvenidas = dataIlu.routes[0];

                rutasActuales.corta = rutaPrincipal.geometry.coordinates.map(c => [c[1], c[0]]);
                rutasActuales.iluminada = rutaAvenidas.geometry.coordinates.map(c => [c[1], c[0]]);

                // Tiempos
                const minCorta = Math.ceil(rutaPrincipal.duration / 60);
                // OSRM 'driving' da la distancia en metros. La dividimos entre 80 (aprox metros caminados por minuto)
                const minIluminada = Math.ceil(rutaAvenidas.distance / 80); 
                
                const descCorta = $('descRutaCorta');
                const descIlu = $('descRutaIluminada');
                
                if(descCorta) descCorta.textContent = `${minCorta} min · Vía peatonal directa`;
                if(descIlu) descIlu.textContent = `${minIluminada} min · Desvío por avenidas`;

                if (!marcadorDestino) {
                    marcadorDestino = L.marker([destinoLat, destinoLng], { icon: crearIcono('marcador-destino', '') }).addTo(mapaEstudiante);
                }
                marcadorDestino.setLatLng([destinoLat, destinoLng]).bindPopup(`<b>${esc(nombreDestino)}</b>`).openPopup();
                
                destinoSeleccionado = true;
                corta.click(); // Seleccionamos la corta por defecto
                mostrarToast(`Rutas trazadas hacia ${nombreDestino}`);

                // Refrescar puntos seguros alrededor del nuevo destino
                cargarPuntosSeguros(destinoLat, destinoLng);
            }
        } catch (error) {
            console.error('Error calculando ruta OSRM:', error);
            mostrarToast('Error al conectar con el servicio de enrutamiento.');
        }
    }

    // 4. Dibujo de ruta en el mapa
    const elegirRuta = (btn, otro, coordenadasRuta, colorLinea, msg) => {
      if (!destinoSeleccionado) {
          mostrarToast('Por favor, busca y selecciona un destino primero.');
          return;
      }
      
      elegir([btn, otro], 'seleccionada', btn);
      if (!coordenadasRuta || !mapaEstudiante) return;
      
      if (trazoRutaActual) mapaEstudiante.removeLayer(trazoRutaActual);
      
      trazoRutaActual = L.polyline(coordenadasRuta, {
          color: colorLinea, weight: 5, opacity: 0.8
      }).addTo(mapaEstudiante);
      
      mapaEstudiante.fitBounds(trazoRutaActual.getBounds(), { padding: [40, 40] });
    };

    corta.addEventListener('click', () => elegirRuta(corta, iluminada, rutasActuales.corta, '#4A578B', 'Mostrando ruta más rápida'));
    iluminada.addEventListener('click', () => elegirRuta(iluminada, corta, rutasActuales.iluminada, '#2E3F6D', 'Mostrando ruta alternativa segura'));

    // 5. Buscador Geocodificador (Nominatim)
    async function buscarUbicacionNominatim(query) {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=pe&viewbox=-77.20,-11.75,-76.70,-12.30&bounded=1&limit=5`;
        try {
            const resp = await fetch(url);
            const data = await resp.json();
            
            listaSugerencias.innerHTML = '';
            
            if (data.length > 0) {
                data.forEach(lugar => {
                    const li = document.createElement('li');
                    li.className = 'sugerencia-item';
                    
                    const partes = lugar.display_name.split(', ');
                    const nombrePrincipal = partes[0];
                    const detalle = partes.slice(1, 3).join(', ');

                    li.innerHTML = `<span class="sugerencia-nombre">${esc(nombrePrincipal)}</span><span class="sugerencia-detalle">${esc(detalle)}</span>`;
                    
                    li.addEventListener('click', () => {
                        inputDestino.value = nombrePrincipal;
                        listaSugerencias.classList.add('oculto');
                        calcularRutasOSRM(parseFloat(lugar.lat), parseFloat(lugar.lon), nombrePrincipal);
                    });
                    
                    listaSugerencias.appendChild(li);
                });
                listaSugerencias.classList.remove('oculto');
            } else {
                listaSugerencias.innerHTML = '<li class="sugerencia-item"><span class="sugerencia-nombre">No se encontraron resultados en Lima</span></li>';
                listaSugerencias.classList.remove('oculto');
            }
        } catch (error) { console.error('Error buscando ubicación:', error); }
    }

    // Input vacío por defecto (regla de inicio limpio)
    if (inputDestino) inputDestino.value = '';

    if (inputDestino && listaSugerencias) {
        inputDestino.addEventListener('input', (e) => {
            clearTimeout(timerBusqueda);
            const query = e.target.value.trim();
            
            if (query.length < 3) {
                listaSugerencias.classList.add('oculto');
                return;
            }
            timerBusqueda = setTimeout(() => buscarUbicacionNominatim(query), 400);
        });

        // Sugerencias rápidas predeterminadas si el input está vacío y se hace clic
        inputDestino.addEventListener('click', (e) => {
            if (e.target.value.trim().length === 0) {
                listaSugerencias.innerHTML = `
                    <li class="sugerencia-item"><span class="sugerencia-nombre">Plaza San Miguel</span><span class="sugerencia-detalle">San Miguel, Lima</span></li>
                    <li class="sugerencia-item"><span class="sugerencia-nombre">Parque de las Leyendas</span><span class="sugerencia-detalle">San Miguel, Lima</span></li>
                `;
                listaSugerencias.classList.remove('oculto');
                
                // Mapeo manual para las rápidas
                qsa('.sugerencia-item', listaSugerencias).forEach((li, idx) => {
                    li.addEventListener('click', () => {
                        const coordsMap = [[-12.0760, -77.0820], [-12.0716, -77.0863]]; // Plaza SM y Parque Leyendas
                        const nombresMap = ['Plaza San Miguel', 'Parque de las Leyendas'];
                        inputDestino.value = nombresMap[idx];
                        listaSugerencias.classList.add('oculto');
                        calcularRutasOSRM(coordsMap[idx][0], coordsMap[idx][1], nombresMap[idx]);
                    });
                });
            }
        });

        document.addEventListener('click', (e) => {
            if (!inputDestino.contains(e.target) && !listaSugerencias.contains(e.target)) {
                listaSugerencias.classList.add('oculto');
            }
        });
    }

    // 6. Botón Iniciar Trayecto Acompañado
    const btnTrayecto = $('btnIniciarTrayecto');
    on(btnTrayecto, 'click', () => {
      if (!destinoSeleccionado) {
          mostrarToast('Por favor, selecciona un destino antes de iniciar el trayecto.');
          return;
      }
      trayectoActivo = !trayectoActivo;
      const destino = (inputDestino && inputDestino.value.trim()) || 'Destino';
      const texto = $('textoIniciarTrayecto');
      if (texto) texto.textContent = trayectoActivo ? 'Trayecto activo · Compartiendo ubicación' : 'Iniciar trayecto acompañado';
      btnTrayecto.style.backgroundColor = trayectoActivo ? 'var(--color-exito-texto)' : '';
      mostrarToast(trayectoActivo ? `Trayecto acompañado iniciado hacia ${destino}` : 'Trayecto acompañado finalizado');
    });
  }

  /* ---------- Reporte rápido (reporte.html) ---------- */
  function iniciarReporte() {
    const anonimo = $('interruptorAnonimo');
    if (!anonimo) return;
    anonimo.addEventListener('change', () => {
      const b = $('btnEnviarReporte');
      if (b) b.textContent = anonimo.checked ? 'Enviar de forma anónima' : 'Enviar reporte con mi perfil';
    });
    enlazarModal('btnCambiarUbicacion', 'btnCerrarModalUbicacion', 'modalUbicacion');
    on('btnAplicarUbicacion', 'click', () => {
      const texto = $('textoUbicacionReporte'), sel = $('selectUbicacion');
      if (texto && sel) texto.textContent = sel.value;
      cerrarModal('modalUbicacion');
      mostrarToast('Ubicación del reporte actualizada');
    });
    on('formReporteRapido', 'submit', (e) => {
      e.preventDefault();
      const tipo = $('tipoIncidente'), detalles = $('detallesIncidente');
      mostrarToast(`Reporte "${tipo ? tipo.value : ''}" enviado en modo ${anonimo.checked ? 'anónimo' : 'identificado'}`);
      if (detalles) detalles.value = '';
    });
  }

  /* ---------- Mi Red de Confianza (red-confianza.html) ---------- */
  function iniciarRedConfianza() {
    const cont = $('contenedorContactos');
    if (!cont) return;
    let contactos = cargarContactos(), editandoId = null;

    const actualizar = (lista, msg) => {
      contactos = lista;
      guardarContactos(contactos);
      pintar();
      if (msg) mostrarToast(msg);
    };

    function pintar() {
      const total = $('kpiContactosTotal'), activos = $('kpiContactosActivos');
      if (total) total.textContent = contactos.length;
      if (activos) activos.textContent = contactos.filter((c) => c.status === 'Activo').length;
      cont.innerHTML = contactos.length ? contactos.map((c) => `
        <div class="contacto-confianza-fila">
          <div class="estudiante-info">
            <div class="usuario-avatar">${esc(c.initial)}</div>
            <div>
              <div class="lugar-titulo">${esc(c.name)}</div>
              <div class="lugar-desc">${esc(c.phone)}</div>
            </div>
          </div>
          <div class="contacto-etiquetas">
            <span class="estado-etiqueta">${esc(c.permission)}</span>
            <span class="estado-etiqueta ${c.status === 'Activo' ? 'finalizada' : 'en-proceso'}">${esc(c.status)}</span>
          </div>
          <div class="contacto-acciones">
            <button type="button" class="btn-secundario btn-editar" data-id="${esc(c.id)}">Editar</button>
            <button type="button" class="btn-secundario btn-eliminar" data-id="${esc(c.id)}">Eliminar</button>
          </div>
        </div>`).join('')
        : '<p class="lugar-desc">Aún no tienes contactos de confianza. Agrega el primero.</p>';
    }

    // Un solo listener para los botones de todas las filas
    cont.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      const id = Number(b.dataset.id);
      if (b.classList.contains('btn-eliminar')) {
        actualizar(contactos.filter((c) => c.id !== id), 'Contacto eliminado de tu Red de Confianza');
      } else {
        const c = contactos.find((x) => x.id === id);
        if (!c) return;
        editandoId = id;
        const nombre = $('entradaNombreContacto'), permiso = $('entradaPermisoContacto'), estadoSel = $('entradaEstadoContacto');
        if (nombre) nombre.value = c.name;
        if (permiso) permiso.value = c.permission;
        if (estadoSel) estadoSel.value = c.status;
        abrirModal('modalFormularioContacto');
      }
    });

    on('btnCancelarContacto', 'click', () => cerrarModal('modalFormularioContacto'));
    on('btnGuardarContacto', 'click', () => {
      const nombre = ($('entradaNombreContacto').value || '').trim();
      if (!nombre) return mostrarToast('Escribe el nombre del contacto');
      cerrarModal('modalFormularioContacto');
      actualizar(contactos.map((c) => c.id !== editandoId ? c : {
        ...c, name: nombre, initial: nombre[0].toUpperCase(),
        permission: $('entradaPermisoContacto').value, status: $('entradaEstadoContacto').value
      }), 'Contacto actualizado');
    });

    pintar();
  }

  /* ---------- Agregar contacto (agregar-contacto.html) ---------- */
  function iniciarAgregarContacto() {
    const nombreIn = $('entradaNombreCompleto'), avatar = $('avatarInicialVistaPrevia');
    const nombreLbl = $('etiquetaNombreVistaPrevia'), relLbl = $('etiquetaRelacionVistaPrevia');
    const canalIn = $('entradaCanalContacto');
    if (!nombreIn || !avatar || !nombreLbl || !relLbl) return;
    const chips = qsa('.btn-relacion-chip'), radios = qsa('.opcion-radio-tarjeta');
    const chipInicial = chips.find((c) => c.classList.contains('activo'));
    let relacion = (chipInicial && chipInicial.dataset.rel) || 'Familiar';

    // Formulario limpio al entrar (el HTML trae datos de ejemplo)
    nombreIn.value = '';
    if (canalIn) canalIn.value = '';
    avatar.textContent = '?';
    nombreLbl.textContent = 'Nuevo contacto';
    relLbl.textContent = `Relación: ${relacion}`;

    nombreIn.addEventListener('input', () => {
      const v = nombreIn.value.trim();
      avatar.textContent = v ? v[0].toUpperCase() : '?';
      nombreLbl.textContent = v || 'Nuevo contacto';
    });

    chips.forEach((b) => b.addEventListener('click', () => {
      elegir(chips, 'activo', b);
      relacion = b.dataset.rel;
      relLbl.textContent = `Relación: ${relacion}`;
    }));

    radios.forEach((c) => c.addEventListener('click', () => {
      elegir(radios, 'seleccionado', c);
      const r = qs('input[type="radio"]', c);
      if (r) r.checked = true;
    }));

    on('btnEnviarInvitacion', 'click', () => {
      const nombre = nombreIn.value.trim(), telefono = canalIn ? canalIn.value.trim() : '';
      if (!nombre || !telefono) return mostrarToast('Completa los nombres y el celular o correo');
      const radio = qs('input[name="permLevel"]:checked');
      const primera = $('interruptorPrimeraRespuesta');
      const lista = cargarContactos();
      lista.push({
        id: Date.now(), initial: nombre[0].toUpperCase(), name: `${nombre} (${relacion})`,
        permission: primera && primera.checked ? 'Primera Respuesta' : (radio ? radio.value : 'Alertas + Trayectos'),
        status: 'Pendiente', phone: telefono
      });
      guardarContactos(lista);
      mostrarToast(`Invitación enviada a ${nombre} (Estado: Pendiente)`);
      setTimeout(() => { location.href = 'red-confianza.html'; }, 1100);
    });
  }

  /* ---------- Historial de alertas y reportes (estudiante/historial.html) ---------- */
  function iniciarHistorialEstudiante() {
    const tbody = $('cuerpoTablaHistorial'), buscador = $('entradaBusquedaHistorial');
    if (!tbody || !buscador) return;
    const pestanas = qsa('[data-filter]');
    const reg = (id, tipo, categoria, titulo, lugar, fecha, estado) =>
      ({ id, tipo, categoria, titulo, lugar, fecha, estado, insignia: estado.toLowerCase() });
    let registros = [
      reg(1, 'alerta', 'Alerta SOS', 'Alerta SOS / Acoso', 'Av. La Marina cdra. 28', '15 Nov - 23:00', 'Finalizada'),
      reg(2, 'alerta', 'Alerta SOS', 'Alerta SOS / Acoso', 'Puerta 2 UPC San Miguel', '01 Nov - 20:30', 'Cancelada'),
      reg(3, 'reporte', 'Reporte', 'Reporte / Poca iluminación', 'Paradero Escardó', '05 Dic - 18:00', 'Registrada'),
      reg(4, 'alerta', 'Alerta SOS', 'Alerta SOS / Acoso', 'Av. Universitaria', '15 Nov - 23:00', 'Finalizada')
    ];
    let filtro = 'todos';

    function pintar() {
      const q = buscador.value.toLowerCase().trim();
      const filas = registros.filter((r) => (filtro === 'todos' || r.tipo === filtro) &&
        [r.titulo, r.lugar, r.fecha].some((t) => t.toLowerCase().includes(q)));
      tbody.innerHTML = filas.length ? filas.map((r) => `
        <tr>
          <td><strong>${esc(r.titulo)}</strong></td>
          <td><span class="estado-etiqueta">${esc(r.categoria)}</span></td>
          <td>${esc(r.lugar)}</td>
          <td>${esc(r.fecha)}</td>
          <td><span class="estado-etiqueta ${esc(r.insignia)}">${esc(r.estado)}</span></td>
          <td style="text-align:right;">
            <button type="button" class="btn-secundario btn-eliminar btn-eliminar-fila" data-id="${esc(r.id)}">Eliminar</button>
          </td>
        </tr>`).join('')
        : '<tr><td colspan="6" style="text-align:center; padding:28px;">No se encontraron registros.</td></tr>';
    }

    tbody.addEventListener('click', (e) => {
      const b = e.target.closest('.btn-eliminar-fila');
      if (!b) return;
      registros = registros.filter((r) => r.id !== Number(b.dataset.id));
      pintar();
      mostrarToast('Registro eliminado');
    });
    pestanas.forEach((b) => b.addEventListener('click', () => {
      marcarFiltroActivo(pestanas, b);
      filtro = b.dataset.filter;
      pintar();
    }));
    buscador.addEventListener('input', pintar);
    pintar();
  }

  /* ---------- Canales de ayuda (canales-ayuda.html) ---------- */
  function iniciarCanalesAyuda() {
    const botones = qsa('.btn-llamar');
    if (!botones.length) return;
    botones.forEach((b) => b.addEventListener('click', () => {
      const { service, number } = b.dataset;
      const titulo = $('tituloServicioLlamada'), texto = $('numeroServicioLlamada'), enlace = $('enlaceConfirmarLlamada');
      if (titulo) titulo.textContent = `Contactar a ${service}`;
      if (texto) texto.textContent = `Número directo: ${number}. Se abrirá tu aplicación de llamadas.`;
      if (enlace) enlace.setAttribute('href', `tel:${number.replace(/[^0-9]/g, '')}`);
      abrirModal('modalLlamada');
    }));
    on('btnCancelarLlamada', 'click', () => cerrarModal('modalLlamada'));
    on('enlaceConfirmarLlamada', 'click', () => cerrarModal('modalLlamada'));
  }

  /* ---------- Configuración y discreción (estudiante/configuracion.html) ---------- */
  function iniciarConfiguracionEstudiante() {
    const interruptores = [
      ['interruptorVibracion', 'vibracion', 'Vibración sutil'],
      ['interruptorPin', 'pin', 'PIN de seguridad para cancelar']
    ];
    const prefs = Almacen.leer(CLAVES.prefs) || {};
    interruptores.forEach(([id, clave, nombre]) => {
      const el = $(id);
      if (!el) return;
      if (typeof prefs[clave] === 'boolean') el.checked = prefs[clave];
      el.addEventListener('change', () => {
        const actuales = Almacen.leer(CLAVES.prefs) || {};
        actuales[clave] = el.checked;
        Almacen.guardar(CLAVES.prefs, actuales);
        mostrarToast(`${nombre}: ${el.checked ? 'activado' : 'desactivado'}`);
      });
    });
    // Si la página muestra el patrón activo, lo rellena con el guardado
    const etiqueta = $('etiquetaPatronActivo');
    const patron = Almacen.leer(CLAVES.patron);
    if (etiqueta && Array.isArray(patron) && patron.length === 3) etiqueta.textContent = `Activo: ${patron.join(' · ')}`;
  }

  /* ---------- Patrón de botones físicos (patron-botones.html) ---------- */
  function iniciarPatronBotones() {
    const presets = qsa('.tarjeta-preajuste-opcion'), fila = $('filaRanurasPersonalizadas');
    if (!presets.length || !fila) return;
    const ranuras = qsa('.capsula', fila);
    const inicial = presets.find((p) => p.classList.contains('seleccionado')) || presets[0];
    let preset = inicial.dataset.preset;
    let activo = inicial.dataset.seq.split(',');
    let personalizado = ranuras.map((r) => r.textContent.trim()).filter(Boolean);

    const marcarPreset = (sel) => presets.forEach((p) => {
      const es = p === sel;
      p.classList.toggle('seleccionado', es);
      const punto = qs('.preajuste-titulo > span', p);   // círculo "radio" decorativo
      if (punto) punto.style.backgroundColor = es ? 'var(--color-primario)' : 'transparent';
    });

    presets.forEach((p) => p.addEventListener('click', () => {
      marcarPreset(p);
      preset = p.dataset.preset;
      activo = p.dataset.seq.split(',');
    }));

    qsa('.btn-agregar-tecla').forEach((b) => b.addEventListener('click', () => {
      if (personalizado.length >= 3) return mostrarToast('El patrón admite máximo 3 pulsaciones');
      personalizado.push(b.dataset.key);
      marcarPreset(null);
      preset = 'custom';
      llenarRanuras(ranuras, personalizado, true);
    }));

    on('btnBorrarTecla', 'click', () => { personalizado.pop(); llenarRanuras(ranuras, personalizado, true); });

    on('btnGuardarPatron', 'click', () => {
      const esCustom = preset === 'custom';
      if (esCustom && personalizado.length < 3) return mostrarToast('Completa las 3 teclas para guardar tu patrón personalizado');
      const seq = esCustom ? personalizado : activo;
      Almacen.guardar(CLAVES.patron, seq);
      mostrarToast(esCustom ? `Patrón personalizado guardado: ${seq.join(' → ')}`
        : `Patrón #${preset} guardado (${seq.join(' → ')})`);
    });
  }

  /* ---------- Tutorial de memoria muscular (tutorial-memoria.html) ---------- */
  function iniciarTutorialMemoria() {
    const puntos = qsa('#puntosRacha .capsula'), ranuras = qsa('#ranurasIntento .capsula');
    const enCurso = $('vistaPracticaEnCurso'), completada = $('vistaPracticaCompletada');
    if (!puntos.length || !ranuras.length || !enCurso || !completada) return;
    const guardado = Almacen.leer(CLAVES.patron);
    const objetivo = Array.isArray(guardado) && guardado.length === 3 ? guardado : ['vol -', 'vol +', 'vol -'];
    let racha = 0, intento = [];
    const aviso = $('avisoIntentoIncorrecto'), contador = $('textoContadorRacha'), pista = $('pistaPatronObjetivo');
    if (pista) pista.textContent = `Patrón objetivo: ${objetivo.join(' · ')}`;

    function pintar() {
      puntos.forEach((p, i) => { p.classList.toggle('completada', i < racha); p.textContent = i < racha ? '✓' : ''; });
      if (contador) contador.textContent = `${racha} de 3 para completar`;
      llenarRanuras(ranuras, intento, false);
      enCurso.style.display = racha >= 3 ? 'none' : 'flex';
      completada.style.display = racha >= 3 ? 'block' : 'none';
    }
    function reiniciar() {
      racha = 0;
      intento = [];
      if (aviso) aviso.style.display = 'none';
      pintar();
    }

    qsa('.btn-tecla-simulada').forEach((b) => b.addEventListener('click', () => {
      if (intento.length >= 3) return;                    // espera a que termine la evaluación
      intento.push(b.dataset.key);
      pintar();
      if (intento.length < 3) return;
      const acierto = intento.every((k, i) => k === objetivo[i]);
      setTimeout(() => {
        racha = acierto ? racha + 1 : 0;
        if (aviso) aviso.style.display = acierto ? 'none' : 'block';
        if (acierto) mostrarToast(`¡Acierto! (${racha} de 3)`);
        intento = [];
        pintar();
      }, 280);
    }));
    on('btnRepetirEntrenamiento', 'click', reiniciar);
    reiniciar();
  }

  /* ---------- Privacidad y consentimiento (privacidad.html) ---------- */
  function iniciarPrivacidad() {
    const ubicacion = $('interruptorAccesoUbicacion');
    if (!ubicacion) return;
    ubicacion.addEventListener('change', () =>
      mostrarToast(ubicacion.checked ? 'Acceso a la ubicación activado' : 'Acceso a la ubicación revocado'));
    enlazarModal('btnAbrirPoliticaCompleta', 'btnCerrarModalPolitica', 'modalPoliticaCompleta');
    on('btnGestionarPermisos', 'click', () => mostrarToast('Preferencias de permisos guardadas correctamente'));
    enlazarModal('btnRevocarConsentimiento', 'btnCancelarRevocar', 'modalRevocar');
    on('btnConfirmarRevocar', 'click', () => {
      ubicacion.checked = false;
      cerrarModal('modalRevocar');
      mostrarToast('Consentimiento revocado y acceso GPS desactivado');
    });
  }

  /* ---------- Perfil del estudiante (estudiante/perfil.html) ---------- */
  function iniciarPerfilEstudiante() {
    on('formPerfilEstudiante', 'submit', (e) => {
      e.preventDefault();
      mostrarToast('Datos de perfil actualizados correctamente');
    });
    on('btnEnviarSoporte', 'click', () => mostrarToast('Solicitud de contacto enviada a soporte.ellaalerta@upc.edu.pe'));
  }

  /* ---------- Entrenamiento inicial (entrenamiento.html) ---------- */
  function iniciarEntrenamiento() {
    const boton = $('btn-vibracion'), numero = $('aciertos-num'), continuar = $('btn-continuar');
    const capsulas = ['cap-1', 'cap-2', 'cap-3'].map($).filter(Boolean);
    if (!boton || !numero || !capsulas.length) return;
    const ICONO_OK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    const TOTAL = capsulas.length;
    let aciertos = 0;

    boton.addEventListener('click', () => {
      if (aciertos >= TOTAL) return;
      capsulas[aciertos].classList.add('completada');
      capsulas[aciertos].innerHTML = ICONO_OK;
      aciertos++;
      numero.textContent = aciertos;
      vibrar(150);
      if (aciertos === TOTAL) {
        if (continuar) continuar.classList.remove('oculto');   // es un <a href="rutas.html">
        boton.disabled = true;
      }
    });
  }


  /* =======================================================
     3. RED DE APOYO
  ======================================================= */
  const AVISOS = [
    { tipo: 'alerta', color: 'rojo', texto: 'Camila activó una alerta · Av. La Marina', hora: '22:50' },
    { tipo: 'trayecto', color: 'ambar', texto: 'Se detuvo 5 min cerca de la Puerta 2', hora: '22:44' },
    { tipo: 'trayecto', color: 'azul', texto: 'Salió de UPC San Miguel', hora: '22:41' },
    { tipo: 'trayecto', color: 'verde', texto: 'Llegó a casa · Trayecto finalizado', hora: 'Ayer 21:58' },
    { tipo: 'trayecto', color: 'azul', texto: 'Inició un trayecto compartido', hora: 'Ayer 21:20' }
  ];
  const RESPUESTAS_BASE = [
    { nombre: 'Mamá', estado: 'Recibió', color: 'azul' },
    { nombre: 'Diego (amigo)', estado: 'En camino', color: 'verde' },
    { nombre: 'Lucía (compañera)', estado: 'No puede', color: 'ambar' }
  ];
  const PERFIL_APOYO_BASE = { nombre: 'Rosa Quispe', correo: 'rosa.quispe@correo.com', tel: '+51 987 111 222', rel: 'Mamá' };

  const perfilApoyo = () => ({ ...PERFIL_APOYO_BASE, ...(Almacen.leer(CLAVES.apoyoPerfil) || {}) });

  /* El menú lateral es HTML fijo: aquí solo se sincroniza el nombre guardado en "Mi Cuenta" */
  function sincronizarMenuApoyo() {
    const p = perfilApoyo();
    qsa('.barra-lateral .usuario-nombre').forEach((n) => { n.textContent = p.nombre; });
    qsa('.barra-lateral .usuario-avatar').forEach((a) => { a.textContent = iniciales(p.nombre); });
  }

  /* Mapa de referencia (SVG) de Centro de Monitoreo y Sala de Crisis */
  function pintarMapaSvg() {
    const mapas = qsa('svg.mapa-svg');
    if (!mapas.length) return;
    const dibujo =
      '<rect width="600" height="340" fill="#D6E2F5"/>' +
      '<g fill="#C3D5EF"><rect x="20" y="20" width="170" height="90" rx="8"/><rect x="230" y="20" width="150" height="90" rx="8"/><rect x="430" y="20" width="150" height="90" rx="8"/>' +
      '<rect x="20" y="230" width="170" height="90" rx="8"/><rect x="430" y="230" width="150" height="90" rx="8"/></g>' +
      '<rect x="250" y="40" width="130" height="70" rx="8" fill="#B3C8E8"/>' +
      '<g fill="#fff"><rect x="0" y="140" width="600" height="46"/><rect x="198" y="0" width="22" height="340"/><rect x="392" y="0" width="22" height="340"/></g>' +
      '<g fill="#2E3F6D" font-family="\'Iosevka Charon\', monospace" font-size="13"><text x="262" y="68" font-weight="bold">UPC San Miguel</text><text x="262" y="86">Puerta 2</text><text x="30" y="168">Av. La Marina</text><text x="440" y="168">Paradero Escardó</text></g>' +
      '<path d="M300 112 L300 163 L470 163" fill="none" stroke="#4A578B" stroke-width="4" stroke-dasharray="8 6"/>' +
      '<circle cx="470" cy="163" r="8" fill="#16A34A"/>' +
      '<circle cx="330" cy="163" r="22" fill="#DC2626" opacity=".2"/><circle cx="330" cy="163" r="9" fill="#DC2626" stroke="#fff" stroke-width="3"/>';
    mapas.forEach((m) => { m.innerHTML = dibujo; });
  }

  /* Fila de aviso: usa las clases de especifico.css (.lugar-seguro-fila.aviso-fila) */
  const ICONOS_AVISO = {
    alerta: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    ubicacion: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    llegada: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
  };
  const CLASE_AVISO = { rojo: 'peligro', ambar: 'aviso', verde: 'exito', azul: 'info' };
  function filaAviso(a) {
    const icono = a.color === 'rojo' ? 'alerta' : a.color === 'verde' ? 'llegada' : 'ubicacion';
    return `
      <div class="lugar-seguro-fila aviso-fila">
        <div class="aviso-contenido">
          <div class="caja-icono aviso-icono ${CLASE_AVISO[a.color] || 'info'}">
            <svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS_AVISO[icono]}</svg>
          </div>
          <div>
            <div class="lugar-titulo">${esc(a.texto)}</div>
            <div class="lugar-desc">${esc(a.hora)}</div>
          </div>
        </div>
      </div>`;
  }
  function pintarAvisos(filtro) {
    const lista = $('lista-avisos'), resumen = $('avisos-resumen');
    if (lista) {
      const items = AVISOS.filter((a) => !filtro || filtro === 'todos' || a.tipo === filtro);
      lista.innerHTML = items.length ? items.map(filaAviso).join('') : '<p class="lugar-desc">Sin avisos con ese filtro.</p>';
    }
    if (resumen) resumen.innerHTML = AVISOS.slice(0, 3).map(filaAviso).join('');
  }

  /* ---------- C2. Centro de Monitoreo ---------- */
  function iniciarCentroMonitoreo() {
    const contenedorMapa = $('mapa-centro-monitoreo');
    const contenedorLista = $('lista-casos-monitoreo');
    const filtroSelect = $('filtroCasos');
    const btnCentrar = $('btnCentrarRadar');
    const panelResumen = $('resumenCasoSeleccionado');
    const contadorVisibles = $('contadorCasosVisibles');
    
    if (!contenedorMapa || !contenedorLista) return;

    let mapaMonitoreo = null;
    const marcadoresMapa = {}; // Para vincular el ID del caso con su marcador en Leaflet
    const tarjetasDOM = {}; // Para vincular el ID del caso con su div HTML

    // Centro geográfico para vista de Lima Metropolitana
    const vistaLimaGeneral = { coords: [-12.0800, -77.0300], zoom: 12 };

    // 1. Base de datos de Casos Activos Simulada
    const casosActivos = [
        {
            id: "caso-1",
            nombre: "Camila R.",
            distrito: "San Miguel",
            ubicacion: "Av. La Marina cdra. 28",
            coords: [-12.0768, -77.0935],
            estado: "peligro",
            etiqueta: "SOS Inminente",
            bateria: "68%",
            hora: "22:50"
        },
        {
            id: "caso-2",
            nombre: "Sofía T.",
            distrito: "Surco",
            ubicacion: "Av. Encalada cdra. 12",
            coords: [-12.1150, -76.9720],
            estado: "movimiento",
            etiqueta: "Trayecto Activo",
            bateria: "82%",
            hora: "22:45"
        },
        {
            id: "caso-3",
            nombre: "Luciana M.",
            distrito: "Miraflores",
            ubicacion: "Parque Kennedy",
            coords: [-12.1215, -77.0298],
            estado: "peligro",
            etiqueta: "Desvío de Ruta",
            bateria: "15%",
            hora: "22:55"
        },
        {
            id: "caso-4",
            nombre: "Valeria Q.",
            distrito: "Los Olivos",
            ubicacion: "Av. Carlos Izaguirre",
            coords: [-11.9950, -77.0700],
            estado: "movimiento",
            etiqueta: "Llegando a destino",
            bateria: "40%",
            hora: "22:30"
        }
    ];

    // 2. Inicializar Mapa (Vista General)
    mapaMonitoreo = crearMapa('mapa-centro-monitoreo', vistaLimaGeneral.coords, vistaLimaGeneral.zoom);
    
    // Icono animado para casos SOS
    const svgSOS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
    // Icono para trayecto normal
    const svgTrayecto = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`;

    const crearIconoMonitoreo = (estado) => {
        const esSOS = estado === 'peligro';
        return L.divIcon({ 
            className: `marcador-crisis ${esSOS ? 'marcador-alerta-viva pulso-activo' : 'marcador-unidad'}`, 
            html: esSOS ? svgSOS : svgTrayecto, 
            iconSize: esSOS ? [36, 36] : [28, 28], 
            iconAnchor: esSOS ? [18, 18] : [14, 14] 
        });
    };

    // 3. Renderizar Casos (Lista y Mapa)
    function renderizarCasos(filtro = 'todas') {
        // Limpiar
        contenedorLista.innerHTML = '';
        Object.values(marcadoresMapa).forEach(m => mapaMonitoreo.removeLayer(m));
        
        let casosMostrados = 0;

        casosActivos.forEach(caso => {
            if (filtro !== 'todas' && caso.estado !== filtro) return;
            
            casosMostrados++;

            // --- 3.1. Crear Tarjeta HTML ---
            const tarjeta = document.createElement('div');
            tarjeta.className = 'tarjeta-caso-monitoreo';
            tarjeta.id = `tarjeta-${caso.id}`;
            const claseEtiqueta = caso.estado === 'peligro' ? 'inminente' : 'finalizada vivo';

            tarjeta.innerHTML = `
                <div class="caso-cabecera">
                    <span class="caso-nombre">${esc(caso.nombre)}</span>
                    <span class="estado-etiqueta ${claseEtiqueta}">${esc(caso.etiqueta)}</span>
                </div>
                <div class="caso-detalle"><strong>${esc(caso.distrito)}:</strong> ${esc(caso.ubicacion)}</div>
                <div class="caso-detalle">Hora: ${esc(caso.hora)} · Batería: ${esc(caso.bateria)}</div>
            `;
            
            contenedorLista.appendChild(tarjeta);
            tarjetasDOM[caso.id] = tarjeta;

            // --- 3.2. Crear Marcador Leaflet ---
            const marcador = L.marker(caso.coords, { icon: crearIconoMonitoreo(caso.estado) })
                .bindPopup(`
                    <b>${esc(caso.nombre)}</b><br>
                    Estado: ${esc(caso.etiqueta)}<br>
                    Ubicación: ${esc(caso.ubicacion)}
                `);
            
            marcador.addTo(mapaMonitoreo);
            marcadoresMapa[caso.id] = marcador;

            // --- 3.3. Sincronización Bidireccional ---
            
            // Función para activar el caso visualmente
            const enfocarCaso = () => {
                // Deseleccionar todas las tarjetas
                Object.values(tarjetasDOM).forEach(t => t.classList.remove('seleccionado'));
                tarjeta.classList.add('seleccionado');
                
                // Centrar mapa y abrir popup
                mapaMonitoreo.flyTo(caso.coords, 16, { duration: 1.5 });
                marcador.openPopup();
                
                // Actualizar panel de resumen inferior
                panelResumen.innerHTML = `<strong>Rastreo activo:</strong> ${esc(caso.nombre)} · ${esc(caso.ubicacion)} (${esc(caso.etiqueta)})`;
            };

            // Al hacer clic en la lista
            tarjeta.addEventListener('click', enfocarCaso);
            
            // Al hacer clic en el pin del mapa
            marcador.on('click', () => {
                enfocarCaso();
                // Hacer scroll automático en la lista para que la tarjeta sea visible
                tarjeta.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        });

        contadorVisibles.textContent = casosMostrados;
        if (casosMostrados === 0) {
            contenedorLista.innerHTML = '<p style="color: var(--color-texto-secundario); padding: 10px;">No hay casos que coincidan con el filtro.</p>';
        }
    }

    // Primera carga
    renderizarCasos();
    setTimeout(() => mapaMonitoreo.invalidateSize(), 400);

    // 4. Conexión de Filtros y Botón de Centrado
    if (filtroSelect) {
        filtroSelect.addEventListener('change', (e) => {
            renderizarCasos(e.target.value);
            // Al filtrar, volvemos a la vista general de Lima para ver los resultados dispersos
            btnCentrar.click();
        });
    }

    if (btnCentrar) {
        btnCentrar.addEventListener('click', () => {
            // Quitar selección de lista
            Object.values(tarjetasDOM).forEach(t => t.classList.remove('seleccionado'));
            // Cerrar popups
            mapaMonitoreo.closePopup();
            // Alejar cámara
            mapaMonitoreo.flyTo(vistaLimaGeneral.coords, vistaLimaGeneral.zoom, { duration: 1.5 });
            // Resetear resumen
            panelResumen.innerHTML = `<strong>Vista General:</strong> Mostrando <span id="contadorCasosVisibles">${Object.values(marcadoresMapa).length}</span> casos activos. Selecciona un caso de la lista.`;
        });
    }

    // Comportamiento Responsive de Leaflet
    window.addEventListener('resize', () => {
        if (mapaMonitoreo) setTimeout(() => mapaMonitoreo.invalidateSize(), 200);
    });
  }

  /* ---------- Historial de Avisos ---------- */
  function iniciarHistorialAvisos() {
    pintarAvisos('todos');
    const botones = qsa('#filtros-avisos [data-f]');
    botones.forEach((b) => b.addEventListener('click', () => {
      marcarFiltroActivo(botones, b);
      pintarAvisos(b.dataset.f);
    }));
  }

  /* ---------- C5. Sala de Crisis ---------- */
  function iniciarSalaCrisis() {
    const listaResp = $('lista-resp');
    const botones = qsa('.acciones-respuesta .btn-primario, .acciones-respuesta .btn-secundario');
    const llamadores = qsa('.btn-llamada');
    const aviso = $('aviso-aut');
    let mapaCrisis = null;
    let trazoRespuesta = null;

    // 1. Datos simulados de la emergencia
    const emergencia = {
        victima: "Camila R.",
        lat: -12.0768,
        lng: -77.0935,
        tipo: "Acoso",
        hora: "22:50",
        bateria: "68%"
    };

    const unidadesApoyo = [
        { id: "Unidad Serenazgo 1", lat: -12.0740, lng: -77.0910, estado: "Disponible" },
        { id: "Caseta Seguridad UPC", lat: -12.0760, lng: -77.0920, estado: "Fija" }
    ];

    // 2. Inicializar Mapa Leaflet
    if ($('mapa-sala-crisis')) {
        mapaCrisis = crearMapa('mapa-sala-crisis', [emergencia.lat, emergencia.lng], 16);

        const crearIcono = (clase, svg) => L.divIcon({ 
            className: `marcador-crisis ${clase}`, html: svg, iconSize: [36, 36], iconAnchor: [18, 18] 
        });

        // Icono de la víctima (Pulsante)
        const svgVictima = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
        L.marker([emergencia.lat, emergencia.lng], { 
            icon: crearIcono('marcador-alerta-viva pulso-activo', svgVictima) 
        }).addTo(mapaCrisis).bindPopup(`
            <b>ALERTA: ${emergencia.victima}</b><br>
            Tipo: ${emergencia.tipo}<br>
            Hora: ${emergencia.hora}<br>
            Batería: ${emergencia.bateria}
        `).openPopup();

        // Iconos de unidades cercanas
        const svgUnidad = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`;
        unidadesApoyo.forEach(u => {
            L.marker([u.lat, u.lng], { 
                icon: crearIcono('marcador-unidad', svgUnidad) 
            }).addTo(mapaCrisis).bindPopup(`<b>${u.id}</b><br>Estado: ${u.estado}`);
        });

        setTimeout(() => refrescarMapa(mapaCrisis), 400);
    }

    // 3. Lógica de Respuesta de Contactos (Simplificada para asegurar renderizado)
    if (listaResp) {
      // Estado de confirmación local para esta sesión
      let yoConfirmado = false;
      
      const renderizarLista = () => {
          const iniciales = [
            { ini: 'M', nom: 'Mamá', estado: 'Recibió' },
            { ini: 'D', nom: 'Diego (amigo)', estado: 'En camino' },
            { ini: 'L', nom: 'Lucía (compañera)', estado: 'No puede', error: true },
            { ini: 'T', nom: 'Tú (Rosa)', estado: yoConfirmado ? 'En camino' : 'Recibió', principal: true, aut: yoConfirmado }
          ];
          
          listaResp.innerHTML = '';
          iniciales.forEach((r) => {
            const fila = document.createElement('div');
            fila.className = 'contacto-confianza-fila interruptor-fila-inicial';
            if (r.principal && !r.aut) fila.id = 'fila-yo';
            fila.innerHTML = `
              <div class="trayecto-estudiante sin-margen-sup">
                <div class="usuario-avatar ${r.principal ? 'avatar-primario' : ''}">${r.ini}</div>
                <div class="contacto-info"><div class="contacto-nombre">${r.nom}</div></div>
              </div>
              <span class="estado-etiqueta ${r.error ? 'cancelada' : (r.estado==='En camino'?'finalizada':'registrada')}">${r.estado}</span>
            `;
            listaResp.appendChild(fila);
          });
      };

      // Primer renderizado
      renderizarLista();

      // Eventos de botones de respuesta
      botones.forEach(b => {
        b.addEventListener('click', () => {
          if (b.disabled) return;
          const resp = b.dataset.resp;
          
          if (resp === 'camino') {
             mostrarToast('Confirmaste que vas en camino');
             yoConfirmado = true;
             renderizarLista(); // Vuelve a dibujar la lista con el estado actualizado
             
             botones.forEach(bx => bx.disabled = true);
             b.textContent = 'Confirmado';
             b.classList.add('seleccionada');

             // Dibuja una línea de tu ubicación a la víctima en el mapa
             if (mapaCrisis) {
                 const miUbicacion = [-12.0780, -77.0890]; // Simulación de tu ubicación
                 if(trazoRespuesta) mapaCrisis.removeLayer(trazoRespuesta);
                 trazoRespuesta = L.polyline([miUbicacion, [emergencia.lat, emergencia.lng]], {
                     color: '#2E3F6D', weight: 4, dashArray: '8, 8'
                 }).addTo(mapaCrisis);
                 mapaCrisis.fitBounds(trazoRespuesta.getBounds(), { padding: [40, 40] });
             }
          } else {
             mostrarToast('Notificaste que no puedes ayudar');
             b.disabled = true;
             b.textContent = 'No puedes ayudar';
          }
        });
      });
    }

    // 4. Lógica de Llamadas a Autoridades
    if (llamadores.length > 0) {
        llamadores.forEach(b => {
          b.addEventListener('click', () => {
             const dest = b.dataset.llamar;
             if (aviso) {
               aviso.hidden = false;
               aviso.innerHTML = `Llamando a <strong>${dest}</strong>. Usa el resumen arriba para reportar.`;
             }
             mostrarToast('Llamada iniciada a ' + dest);
          });
        });
    }
  }


  
  /* ---------- Mi Cuenta ---------- */
  function iniciarMiCuenta() {
    const campos = { nombre: 'pf-nombre', correo: 'pf-correo', tel: 'pf-tel', rel: 'pf-rel' };
    if (!$(campos.nombre) || !$('guardar-perfil')) return;
    const mostrarPerfil = () => {
      const p = perfilApoyo();
      Object.keys(campos).forEach((k) => { $(campos[k]).value = p[k]; });
      const lado = $('perfil-nombre-lado'), av = $('perfil-avatar');
      if (lado) lado.textContent = p.nombre;
      if (av) av.textContent = iniciales(p.nombre);
    };
    mostrarPerfil();

    on('guardar-perfil', 'click', () => {
      let ok = true;
      Object.keys(campos).forEach((k) => {
        const input = $(campos[k]);
        const valido = input.value.trim() !== '' && (k !== 'correo' || /^\S+@\S+\.\S+$/.test(input.value.trim()));
        input.setAttribute('aria-invalid', String(!valido));
        if (!valido) ok = false;
      });
      if (!ok) return mostrarToast('Revisa los campos marcados.');
      const nuevo = {};
      Object.keys(campos).forEach((k) => { nuevo[k] = $(campos[k]).value.trim(); });
      Almacen.guardar(CLAVES.apoyoPerfil, nuevo);
      mostrarPerfil();
      sincronizarMenuApoyo();
      mostrarToast('Cambios guardados.');
    });
    on('cambiar-clave', 'click', () => mostrarToast('Te enviamos un enlace a ' + perfilApoyo().correo));
  }


  /* =======================================================
    4. SEGURIDAD
  ======================================================= */

  /* ---------- Bandeja de alertas (bandeja-alerta.html) ---------- */
  function iniciarBandejaAlertas() {
    const ui = {
      etiqueta: $('detalle-etiqueta'), titulo: $('detalle-titulo'), direccion: $('detalle-direccion'),
      tiempo: $('detalle-tiempo'), coordenadas: $('detalle-coordenadas'), atender: $('btn-marcar-atendida')
    };
    if (!ui.etiqueta || !ui.titulo) return;
    const alertas = {};                       // id → datos de la alerta
    const atendidas = new Set((Almacen.leer(CLAVES.segAtendidas, true) || []).map(String));
    let activa = null, mapa = null, marcador = null;

    // Elementos de búsqueda y filtros
    const inputBuscador = $('buscadorAlertas');
    const botonesFiltro = qsa('#filtrosAlertas button');
    const contador = $('contadorAlertas');
    const contenedorLista = $('contenedorListaAlertas');
    let filtroActual = 'todas';
    let mensajeVacio = null;

    /* Los botones "Ver" traen los datos en su onclick="cargarDetalleAlerta('…', …)".
       Se leen una vez y se reemplazan por un listener. */
    const ARGUMENTOS = /'((?:\\.|[^'\\])*)'/g;
    qsa('[id^="btn-tarjeta-"]').forEach((btn) => {
      const args = Array.from((btn.getAttribute('onclick') || '').matchAll(ARGUMENTOS)).map((m) => m[1].replace(/\\'/g, "'"));
      if (args.length < 7) { console.warn('[EllaAlerta] Botón de alerta sin datos legibles:', btn.id); return; }
      const [etiqueta, color, titulo, direccion, hora, coords, id] = args;
      alertas[id] = { etiqueta, color, titulo, direccion, hora, coords, id };
      btn.removeAttribute('onclick');
      btn.addEventListener('click', () => mostrarDetalle(alertas[id]));
    });

    function estiloEtiqueta(atendida) {   // reutiliza las insignias del CSS en vez de colores en línea
      ui.etiqueta.className = atendida ? 'ruta-insignia-segura' : 'ruta-insignia-peligro';
      ui.etiqueta.style.backgroundColor = '';
      ui.etiqueta.style.color = '';
    }

    function mostrarDetalle(a) {
      activa = a;
      const yaAtendida = atendidas.has(String(a.id)) || /ATENDIDA/i.test(a.etiqueta);
      ui.etiqueta.textContent = yaAtendida ? 'ATENDIDA FINALIZADA' : a.etiqueta;
      estiloEtiqueta(yaAtendida);
      ui.titulo.textContent = a.titulo;
      ui.direccion.textContent = a.direccion;
      if (ui.tiempo) ui.tiempo.textContent = a.hora;
      if (ui.coordenadas) ui.coordenadas.textContent = 'Coordenadas: ' + a.coords;
      if (ui.atender) ui.atender.style.display = yaAtendida ? 'none' : '';
      elegir(qsa('[id^="tarjeta-"]'), 'seleccionada', $('tarjeta-' + a.id));

      const [lat, lng] = a.coords.split(',').map(parseFloat);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (!mapa) {
        mapa = crearMapa('map', [lat, lng], 17);
        if (mapa) marcador = L.marker([lat, lng]).addTo(mapa);
      } else {
        mapa.setView([lat, lng], 17);
        marcador.setLatLng([lat, lng]);
      }
      refrescarMapa(mapa);
    }

    function pintarTarjetaAtendida(id) {
      const tarjeta = $('tarjeta-' + id);
      if (!tarjeta) return;
      const insignia = qs('[class*="ruta-insignia"]', tarjeta);
      if (insignia) {
        insignia.classList.remove('ruta-insignia-peligro', 'ruta-insignia-moderada');
        insignia.classList.add('ruta-insignia-segura');
        insignia.textContent = 'Atendida';
      }
      tarjeta.style.borderLeftColor = 'var(--color-alerta-verde)';
    }

    // --- NUEVO: Lógica combinada de Filtrado y Búsqueda ---
    const normalizar = (str) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

    function aplicarFiltrosYBusqueda() {
        const query = inputBuscador ? normalizar(inputBuscador.value) : '';
        let visibles = 0;

        Object.values(alertas).forEach(a => {
            const tarjeta = $('tarjeta-' + a.id);
            if (!tarjeta) return;

            const esAtendida = atendidas.has(String(a.id)) || /ATENDIDA/i.test(a.etiqueta);
            
            // 1. Evaluar filtro por estado
            let pasaEstado = true;
            if (filtroActual === 'pendientes' && esAtendida) pasaEstado = false;
            if (filtroActual === 'atendidas' && !esAtendida) pasaEstado = false;

            // 2. Evaluar búsqueda por texto
            let pasaBusqueda = true;
            if (query) {
                const textoPlano = normalizar(a.titulo + ' ' + a.direccion);
                pasaBusqueda = textoPlano.includes(query);
            }

            // Mostrar u ocultar la tarjeta
            if (pasaEstado && pasaBusqueda) {
                tarjeta.style.display = '';
                visibles++;
            } else {
                tarjeta.style.display = 'none';
            }
        });

        // 3. Actualizar contador superior
        if (contador) contador.textContent = `${visibles} alerta${visibles !== 1 ? 's' : ''}`;

        // 4. Mostrar estado vacío si no hay resultados
        if (visibles === 0) {
            if (!mensajeVacio && contenedorLista) {
                mensajeVacio = document.createElement('p');
                mensajeVacio.className = 'lugar-desc mt-3';
                mensajeVacio.style.textAlign = 'center';
                contenedorLista.appendChild(mensajeVacio);
            }
            if (mensajeVacio) {
                mensajeVacio.textContent = 'No se encontraron alertas con estos filtros.';
                mensajeVacio.style.display = 'block';
            }
        } else if (mensajeVacio) {
            mensajeVacio.style.display = 'none';
        }
    }

    // Eventos de Búsqueda y Filtros
    if (inputBuscador) {
        inputBuscador.addEventListener('input', aplicarFiltrosYBusqueda);
    }
    
    if (botonesFiltro.length > 0) {
        botonesFiltro.forEach(btn => {
            btn.addEventListener('click', () => {
                marcarFiltroActivo(botonesFiltro, btn); // Función global de tu JS
                filtroActual = btn.dataset.filtro;
                aplicarFiltrosYBusqueda();
            });
        });
    }

    function marcarComoAtendida() {
      if (!activa) return mostrarToast('Selecciona una alerta primero.');
      atendidas.add(String(activa.id));
      Almacen.guardar(CLAVES.segAtendidas, Array.from(atendidas), true);
      ui.etiqueta.textContent = 'ATENDIDA FINALIZADA';
      estiloEtiqueta(true);
      if (ui.atender) ui.atender.style.display = 'none';
      pintarTarjetaAtendida(activa.id);
      mostrarToast('Alerta marcada como atendida');
      
      // Si el filtro "Pendientes" está activo, actualizar la vista oculta la tarjeta
      aplicarFiltrosYBusqueda();
    }

    if (ui.atender) {
      ui.atender.removeAttribute('onclick');
      ui.atender.addEventListener('click', marcarComoAtendida);
    }
    
    atendidas.forEach(pintarTarjetaAtendida);   // conserva el estado al volver a la página
    aplicarFiltrosYBusqueda();                  // Actualizar contador inicial
  }

  /* ---------- Mapa perimetral (mapa-perimetral.html) ---------- */
  /* ---------- D2. Mapa perimetral (Seguridad) ---------- */
  function iniciarMapaPerimetral() {
    const contenedorMapa = $('mapa-zonas');
    if (!contenedorMapa) return;

    // 1. Base de datos simulada de Zonas ampliada (valores estandarizados)
    const baseDatosZonas = [
        {
            nombre: "Av. La Marina - Cuadra 25", coordenadas: [-12.0765, -77.0910], radio: 120,
            nivelRiesgo: "alta", fecha: "ultimo-dia", franjaHoraria: "noche", tipoIncidente: "robo",
            descripcion: "Reportes recurrentes de arrebatos a estudiantes en paradero."
        },
        {
            nombre: "Calle Escardó - Acceso Lateral", coordenadas: [-12.0735, -77.0890], radio: 90,
            nivelRiesgo: "media", fecha: "ultima-semana", franjaHoraria: "tarde", tipoIncidente: "acoso",
            descripcion: "Incidentes esporádicos en la ruta peatonal hacia el campus."
        },
        {
            nombre: "Parque de las Leyendas (Exteriores)", coordenadas: [-12.0710, -77.0870], radio: 150,
            nivelRiesgo: "alta", fecha: "ultimo-mes", franjaHoraria: "manana", tipoIncidente: "robo",
            descripcion: "Zona con alto flujo de transeúntes, reportes de hurto de celulares."
        },
        {
            nombre: "Perímetro UPC - Puerta 2", coordenadas: [-12.0770, -77.0930], radio: 60,
            nivelRiesgo: "segura", fecha: "todo", franjaHoraria: "todo", tipoIncidente: "ninguno",
            descripcion: "Presencia constante de seguridad patrimonial e iluminación óptima."
        },
        {
            nombre: "Av. Los Patriotas", coordenadas: [-12.0785, -77.0955], radio: 110,
            nivelRiesgo: "media", fecha: "ultima-semana", franjaHoraria: "noche", tipoIncidente: "robo",
            descripcion: "Falta de alumbrado público, propensión a hurtos rápidos."
        },
        {
            nombre: "Calle Parque", coordenadas: [-12.0750, -77.0850], radio: 80,
            nivelRiesgo: "media", fecha: "ultimo-dia", franjaHoraria: "manana", tipoIncidente: "acoso",
            descripcion: "Reporte reciente de acoso verbal durante la mañana."
        },
        {
            nombre: "Av. Universitaria - Cruce peatonal", coordenadas: [-12.0790, -77.0880], radio: 100,
            nivelRiesgo: "alta", fecha: "ultimo-mes", franjaHoraria: "tarde", tipoIncidente: "robo",
            descripcion: "Zona de alto tráfico vehicular, descuidistas operando en el semáforo."
        }
    ];

    const estilosRiesgo = {
        alta: { color: '#EF4444', fillColor: '#EF4444', fillOpacity: 0.35, weight: 2 },
        media: { color: '#F59E0B', fillColor: '#F59E0B', fillOpacity: 0.35, weight: 2 },
        segura: { color: '#10B981', fillColor: '#10B981', fillOpacity: 0.35, weight: 2 }
    };

    // 2. Inicializar el mapa de Leaflet
    const mapaZonas = crearMapa('mapa-zonas', [-12.0749, -77.0912], 15);
    const capaCirculos = L.layerGroup().addTo(mapaZonas);

    // 3. Función para renderizar zonas
    function renderizarZonas(zonas) {
        capaCirculos.clearLayers();
        
        if (zonas.length === 0) {
            mostrarToast("No hay zonas que coincidan con los filtros seleccionados.");
            return;
        }

        zonas.forEach(zona => {
            const circulo = L.circle(zona.coordenadas, { radius: zona.radio, ...estilosRiesgo[zona.nivelRiesgo] });
            const riesgoBadge = zona.nivelRiesgo === 'alta' ? 'Alta (Rojo)' : (zona.nivelRiesgo === 'media' ? 'Media (Ámbar)' : 'Segura (Verde)');
            
            // Capitalizar la primera letra del incidente para la vista
            const incidenteFormateado = zona.tipoIncidente.charAt(0).toUpperCase() + zona.tipoIncidente.slice(1);
            
            const popupHTML = `
                <b>${esc(zona.nombre)}</b>
                <p><strong>Riesgo:</strong> ${riesgoBadge}</p>
                <p><strong>Incidente típico:</strong> ${zona.tipoIncidente === 'ninguno' ? 'Sin incidentes' : esc(incidenteFormateado)}</p>
                <p><strong>Franja:</strong> ${zona.franjaHoraria === 'todo' ? 'General' : esc(zona.franjaHoraria)}</p>
                <p style="margin-top: 8px;"><em>${esc(zona.descripcion)}</em></p>
            `;
            
            circulo.bindPopup(popupHTML).addTo(capaCirculos);
        });
    }

    // Renderizado inicial (mostrar todas)
    renderizarZonas(baseDatosZonas);

    // 4. Lógica estricta y jerárquica del Botón "Aplicar filtros"
    const btnAplicar = $('btnAplicarFiltros');
    const selectFecha = $('fecha');
    const selectHora = $('hora');
    const selectIncidente = $('incidente');
    const textoResumen = $('textoResumenFiltros');

    if (btnAplicar) {
        btnAplicar.addEventListener('click', () => {
            const valFecha = selectFecha.value;
            const valHora = selectHora.value;
            const valIncidente = selectIncidente.value;

            const zonasFiltradas = baseDatosZonas.filter(zona => {
                // 4.1. Lógica Acumulativa de Fechas
                let pasaFecha = false;
                if (valFecha === 'todo' || zona.fecha === 'todo') {
                    pasaFecha = true;
                } else if (valFecha === 'ultimo-mes') {
                    pasaFecha = ['ultimo-mes', 'ultima-semana', 'ultimo-dia'].includes(zona.fecha);
                } else if (valFecha === 'ultima-semana') {
                    pasaFecha = ['ultima-semana', 'ultimo-dia'].includes(zona.fecha);
                } else if (valFecha === 'ultimo-dia') {
                    pasaFecha = (zona.fecha === 'ultimo-dia');
                }

                // 4.2. Lógica directa de Hora e Incidente
                let pasaHora = (valHora === 'todo') || (zona.franjaHoraria === 'todo') || (zona.franjaHoraria === valHora);
                let pasaIncidente = (valIncidente === 'todo') || (zona.tipoIncidente === 'ninguno') || (zona.tipoIncidente === valIncidente);

                // Si seleccionas un incidente específico (ej. robo), debes ocultar las zonas seguras (que no tienen incidentes)
                if (valIncidente !== 'todo' && zona.tipoIncidente === 'ninguno') {
                    pasaIncidente = false;
                }

                return pasaFecha && pasaHora && pasaIncidente;
            });

            renderizarZonas(zonasFiltradas);
            mostrarToast("Filtros de mapa aplicados");

            if (textoResumen) {
                textoResumen.textContent = `${selectFecha.options[selectFecha.selectedIndex].text} • ${selectHora.options[selectHora.selectedIndex].text}`;
            }

            if (window.innerWidth <= 700) btnToggleFiltros.click();
        });
    }

    // 5. Comportamiento Toggle
    const btnToggleFiltros = $('btnToggleFiltros');
    const panelFiltros = $('panelFiltrosZonas');

    if (btnToggleFiltros && panelFiltros) {
        btnToggleFiltros.addEventListener('click', () => {
            panelFiltros.classList.toggle('oculto');
            
            if (panelFiltros.classList.contains('oculto')) {
                btnToggleFiltros.style.backgroundColor = 'transparent';
                btnToggleFiltros.style.color = 'var(--color-primario)';
            } else {
                btnToggleFiltros.style.backgroundColor = 'var(--color-velo-claro)';
                btnToggleFiltros.style.color = 'var(--color-titulo)';
            }
        });
    }
  }

  /* ---------- Analítica y exportación --------------*/
  /* ---------- D3. Analítica (analitica.html) ---------- */
  function iniciarAnalitica() {
    const btnExportar = $('btnExportarPDF');
    if (!btnExportar) return;

    btnExportar.addEventListener('click', async () => {
        const spanTexto = btnExportar.querySelector('span');
        const textoOriginal = spanTexto ? spanTexto.textContent : 'Exportar PDF';

        // 1. Feedback visual: estado de carga
        btnExportar.disabled = true;
        btnExportar.style.opacity = '0.7';
        if (spanTexto) spanTexto.textContent = 'Generando PDF...';

        try {
            // Inicializar jsPDF (destructuración de la librería UMD)
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            // Configuración de márgenes y paleta EllaAlerta
            const margenIzq = 14;
            let yPos = 20;
            const colorPrimario = [46, 63, 109]; // #2E3F6D (Cobalto)
            const colorVerde = [22, 163, 74];    // #16A34A (Éxito)
            const colorTexto = [71, 85, 105];    // Texto suave

            // 2. Encabezado institucional y Sello
            doc.setFontSize(18);
            doc.setTextColor(colorPrimario[0], colorPrimario[1], colorPrimario[2]);
            doc.setFont('helvetica', 'bold');
            doc.text('Reporte Analítico - Seguridad Patrimonial', margenIzq, yPos);
            
            yPos += 8;
            doc.setFontSize(10);
            doc.setTextColor(colorTexto[0], colorTexto[1], colorTexto[2]);
            doc.setFont('helvetica', 'normal');
            const fechaActual = new Date().toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' });
            doc.text(`Generado el: ${fechaActual} | Campus: UPC San Miguel`, margenIzq, yPos);

            yPos += 7;
            doc.setTextColor(colorVerde[0], colorVerde[1], colorVerde[2]);
            doc.setFont('helvetica', 'bold');
            doc.text('✓ Identidad protegida: Registros estrictamente anonimizados', margenIzq, yPos);

            yPos += 15;

            // 3. Extracción de KPIs desde las tarjetas HTML
            // 3. Extracción de KPIs desde las tarjetas HTML
            const tarjetas = qsa('.tarjeta-metrica');
            
            // Declaramos las variables FUERA del if para que existan al guardar el historial
            let valTotal = '--', valZona = '--', valHora = '--';
            
            if (tarjetas.length >= 3) {
                // Asignamos los valores reales si existen las tarjetas
                valTotal = qs('.metrica-valor', tarjetas[0]).textContent.trim();
                valZona = qs('.metrica-valor', tarjetas[1]).textContent.trim();
                valHora = qs('.metrica-valor', tarjetas[2]).textContent.trim();

                doc.setFontSize(12);
                doc.setTextColor(colorPrimario[0], colorPrimario[1], colorPrimario[2]);
                doc.text('Indicadores Principales', margenIzq, yPos);
                
                yPos += 8;
                doc.setFontSize(10);
                doc.setTextColor(0, 0, 0);
                doc.setFont('helvetica', 'normal');
                doc.text(`• Total de incidentes (Mes): ${valTotal}`, margenIzq + 5, yPos);
                yPos += 6;
                doc.text(`• Zona más crítica: ${valZona}`, margenIzq + 5, yPos);
                yPos += 6;
                doc.text(`• Hora pico: ${valHora}`, margenIzq + 5, yPos);
                yPos += 12;
            }

            // 4. Tabla dinámica usando jsPDF-AutoTable
            doc.setFontSize(12);
            doc.setTextColor(colorPrimario[0], colorPrimario[1], colorPrimario[2]);
            doc.setFont('helvetica', 'bold');
            doc.text('Registro de Casos Anonimizados', margenIzq, yPos);
            yPos += 4;

            const tablaOriginal = qs('.tabla-contenedor table');
            
            doc.autoTable({
                html: tablaOriginal,
                startY: yPos,
                theme: 'striped',
                headStyles: { fillColor: colorPrimario, textColor: [255, 255, 255] },
                styles: { font: 'helvetica', fontSize: 9, cellPadding: 4 },
                didParseCell: function(data) {
                    // Limpia espacios en blanco residuales dejados por las etiquetas <span> en el HTML
                    if (typeof data.cell.text === 'string') {
                        data.cell.text = data.cell.text.trim().replace(/\s+/g, ' ');
                    } else if (Array.isArray(data.cell.text)) {
                        data.cell.text = data.cell.text.map(s => s.trim().replace(/\s+/g, ' '));
                    }
                }
            });

            // 5. Compilación y Descarga
            doc.save('Reporte_EllaAlerta_Analitica.pdf');
            mostrarToast('Reporte exportado exitosamente en formato PDF');
            
            // --- NUEVO: Guardar en Historial (localStorage) ---
            const fechaHora = new Date();
            const mesActual = fechaHora.toLocaleString('es-PE', { month: 'long' });
            const mesCapitalizado = mesActual.charAt(0).toUpperCase() + mesActual.slice(1);
            
            // Extraer la data pura de la tabla para guardarla
            const filasData = [];
            const filasHTML = qsa('.tabla-contenedor tbody tr');
            filasHTML.forEach(tr => {
                const celdasHTML = Array.from(tr.querySelectorAll('td'));
                const celdas = celdasHTML.map(td => td.textContent.trim().replace(/\s+/g, ' '));
                filasData.push(celdas);
            });

            const nuevoRegistro = {
                id: 'pdf_' + Date.now(),
                nombre: `Reporte_Analitica_${fechaHora.toISOString().split('T')[0]}.pdf`,
                fechaCorta: fechaHora.toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }),
                mes: mesCapitalizado,
                filtro: 'Resumen Mensual (Todos)',
                peso: 'Aprox. 1.2 MB',
                // Guardamos el snapshot usando las variables que ahora tienen alcance correcto
                snapshot: {
                    total: valTotal, zona: valZona, hora: valHora,
                    tabla: filasData
                }
            };

            const historialLocal = Almacen.leer('ellaAlertaHistorialPDF') || [];
            historialLocal.unshift(nuevoRegistro); // Agrega al principio
            Almacen.guardar('ellaAlertaHistorialPDF', historialLocal);
            // ---------------------------------------------------
            // ---------------------------------------------------

        } catch (error) {
            console.error('Error generando PDF:', error);
            mostrarToast('Hubo un error al generar el archivo PDF.');
        } finally {
            // 6. Restaurar el botón a su estado original
            btnExportar.disabled = false;
            btnExportar.style.opacity = '1';
            if (spanTexto) spanTexto.textContent = textoOriginal;
        }
    });
  }

  /* ---------- D4. Historial de Reportes Exportados (historial.html) ---------- */
  function iniciarHistorialReportes() {
    const contenedor = qs('.lista-reportes-pdf');
    const inputBuscar = qs('.caja-busqueda input');
    const selectMes = qs('.filtro-meses select');
    const btnGenerar = qs('.acciones-encabezado .btn-primario');
    
    if (!contenedor) return;

    let registrosHistorial = [];
    let pdfActualURL = null; // Para limpiar la memoria (Revoke URL)
    let registroSeleccionado = null;

    // 1. Botón superior: Redirigir a Analítica
    if (btnGenerar) {
        btnGenerar.addEventListener('click', () => location.href = 'analitica.html');
    }

    // 2. Cargar registros (Ejemplos fijos + Dinámicos guardados)
    function cargarRegistros() {
        const registrosEjemplo = [
            { id: 'ej1', nombre: 'Reporte_incidencia.pdf', fechaCorta: '15 Nov 2026', mes: 'Noviembre', filtro: 'Últimos 7 días (Zona Roja)', peso: '1.2 MB', snapshot: null },
            { id: 'ej2', nombre: 'Reporte_semanal.pdf', fechaCorta: '08 Nov 2026', mes: 'Noviembre', filtro: 'Turno noche', peso: '980 KB', snapshot: null }
        ];
        const dinamicos = Almacen.leer('ellaAlertaHistorialPDF') || [];
        
        // Combina: Dinámicos (más recientes) + Ejemplos (al final)
        registrosHistorial = [...dinamicos, ...registrosEjemplo];
        renderizarLista();
    }

    // 3. Renderizar Lista y Filtros
    function renderizarLista() {
        const query = (inputBuscar ? inputBuscar.value.toLowerCase().trim() : '');
        const mesFiltro = (selectMes ? selectMes.value : 'Todos los meses');

        contenedor.innerHTML = '';
        let mostrados = 0;

        registrosHistorial.forEach(reg => {
            const coincideNombre = reg.nombre.toLowerCase().includes(query);
            const coincideMes = mesFiltro === 'Todos los meses' || reg.mes === mesFiltro;

            if (coincideNombre && coincideMes) {
                mostrados++;
                const article = document.createElement('article');
                article.className = 'tarjeta-pdf';
                article.innerHTML = `
                    <div class="pdf-info">
                        <div class="caja-icono">
                            <svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                        </div>
                        <div class="pdf-detalles">
                            <h4>${esc(reg.nombre)}</h4>
                            <p>Generado: ${esc(reg.fechaCorta)} • Filtro: ${esc(reg.filtro)} • Peso: ${esc(reg.peso)}</p>
                        </div>
                    </div>
                    <div class="pdf-acciones">
                        <button type="button" class="btn-ver-pdf" aria-label="Ver PDF" data-id="${reg.id}"><svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>
                        <button type="button" class="btn-secundario btn-compacto btn-descargar-pdf" data-id="${reg.id}"><svg class="icono icono-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> Descargar</button>
                    </div>
                `;
                contenedor.appendChild(article);
            }
        });

        if (mostrados === 0) {
            contenedor.innerHTML = '<p class="lugar-desc mt-3 text-center">No se encontraron reportes con estos criterios.</p>';
        }

        // Asignar eventos a los nuevos botones
        qsa('.btn-ver-pdf', contenedor).forEach(btn => btn.addEventListener('click', (e) => manejarAccionPDF(e.currentTarget.dataset.id, 'ver')));
        qsa('.btn-descargar-pdf', contenedor).forEach(btn => btn.addEventListener('click', (e) => manejarAccionPDF(e.currentTarget.dataset.id, 'descargar')));
    }

    if (inputBuscar) inputBuscar.addEventListener('input', renderizarLista);
    if (selectMes) selectMes.addEventListener('change', renderizarLista);

    // 4. Motor de Reconstrucción del PDF
    function reconstruirPDF(registro) {
        if (!window.jspdf) {
            mostrarToast('La librería de PDF aún no ha cargado.');
            return null;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const margenIzq = 14;
        let yPos = 20;
        const colorPrimario = [46, 63, 109];

        doc.setFontSize(18);
        doc.setTextColor(colorPrimario[0], colorPrimario[1], colorPrimario[2]);
        doc.setFont('helvetica', 'bold');
        doc.text('Reporte Analítico - Seguridad Patrimonial', margenIzq, yPos);
        
        yPos += 8;
        doc.setFontSize(10);
        doc.setTextColor(71, 85, 105);
        doc.setFont('helvetica', 'normal');
        doc.text(`Generado el: ${registro.fechaCorta} | Campus: UPC San Miguel`, margenIzq, yPos);

        yPos += 15;

        // Si es un reporte simulado de ejemplo (no tiene snapshot)
        if (!registro.snapshot) {
            doc.setFont('helvetica', 'italic');
            doc.text('(Este es un reporte archivado de ejemplo. No contiene datos dinámicos.)', margenIzq, yPos);
            return doc;
        }

        // Inyectar datos del snapshot guardado
        doc.setFontSize(12);
        doc.setTextColor(colorPrimario[0], colorPrimario[1], colorPrimario[2]);
        doc.setFont('helvetica', 'bold');
        doc.text('Indicadores Principales', margenIzq, yPos);
        
        yPos += 8;
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'normal');
        doc.text(`• Total de incidentes (Mes): ${registro.snapshot.total}`, margenIzq + 5, yPos);
        yPos += 6;
        doc.text(`• Zona más crítica: ${registro.snapshot.zona}`, margenIzq + 5, yPos);
        yPos += 6;
        doc.text(`• Hora pico: ${registro.snapshot.hora}`, margenIzq + 5, yPos);
        yPos += 12;

        doc.setFontSize(12);
        doc.setTextColor(colorPrimario[0], colorPrimario[1], colorPrimario[2]);
        doc.setFont('helvetica', 'bold');
        doc.text('Registro de Casos Anonimizados', margenIzq, yPos);
        yPos += 4;

        doc.autoTable({
            head: [['CASO', 'INCIDENTE', 'UBICACIÓN', 'FECHA', 'HORA', 'ZONA']],
            body: registro.snapshot.tabla,
            startY: yPos,
            theme: 'striped',
            headStyles: { fillColor: colorPrimario, textColor: [255, 255, 255] },
            styles: { font: 'helvetica', fontSize: 9, cellPadding: 4 }
        });

        return doc;
    }

    // 5. Manejar clicks (Ver / Descargar)
    function manejarAccionPDF(id, accion) {
        registroSeleccionado = registrosHistorial.find(r => r.id === id);
        if (!registroSeleccionado) return;

        mostrarToast('Procesando documento...');
        
        setTimeout(() => {
            const doc = reconstruirPDF(registroSeleccionado);
            if (!doc) return;

            if (accion === 'descargar') {
                doc.save(registroSeleccionado.nombre);
                mostrarToast('Descarga completada');
            } else if (accion === 'ver') {
                const tituloModal = $('tituloModalPDF');
                const iframe = $('iframeVisorPDF');
                
                if (tituloModal) tituloModal.textContent = `Vista Previa: ${registroSeleccionado.nombre}`;
                
                // Generar Blob URL
                const blob = doc.output('blob');
                if (pdfActualURL) URL.revokeObjectURL(pdfActualURL); // Limpia memoria anterior
                pdfActualURL = URL.createObjectURL(blob);
                
                if (iframe) iframe.src = pdfActualURL + '#toolbar=0'; // Toolbar=0 oculta herramientas nativas de Adobe en Chrome
                
                abrirModal('modalVistaPDF'); // Función global de tu JS
            }
        }, 100);
    }

    // 6. Botones del Modal de Vista Previa
    enlazarModal('btnCancelarPDF', 'btnCerrarModalPDF', 'modalVistaPDF'); // Función global
    
    const btnDescargaModal = $('btnDescargarDesdeModal');
    if (btnDescargaModal) {
        btnDescargaModal.addEventListener('click', () => {
            if (registroSeleccionado) {
                const doc = reconstruirPDF(registroSeleccionado);
                if (doc) doc.save(registroSeleccionado.nombre);
                cerrarModal('modalVistaPDF');
                mostrarToast('Descarga completada');
            }
        });
    }

    // Limpieza de memoria al cerrar
    const limpiarMemoria = () => {
        const iframe = $('iframeVisorPDF');
        if (iframe) iframe.src = '';
        if (pdfActualURL) { URL.revokeObjectURL(pdfActualURL); pdfActualURL = null; }
    };
    on('btnCerrarModalPDF', 'click', limpiarMemoria);
    on('btnCancelarPDF', 'click', limpiarMemoria);

    // Inicializar
    cargarRegistros();
  }


  /* =======================================================
     5. PÚBLICO (login.html)
     Contrato para login.html: <select id="perfil"> con los valores
     "estudiante" | "red_apoyo" | "seguridad", y el botón de entrada
     como <button id="btnIngresar"> o un <form id="formLogin">.
     También sirve onclick="ingresar()" (se expone solo en esta carpeta).
  ======================================================= */
  const DESTINOS_LOGIN = {
    estudiante: 'estudiante/alerta.html',
    red_apoyo: 'red-confianza/centro-monitoreo.html',
    'red-apoyo': 'red-confianza/centro-monitoreo.html',
    seguridad: 'seguridad/bandeja-alerta.html'
  };
  function ingresar(perfil) {
    const sel = $('perfil');
    const clave = perfil || (sel && sel.value);
    const destino = DESTINOS_LOGIN[clave];
    if (!destino) return mostrarToast('Selecciona un perfil para ingresar.');
    location.href = CTX.raiz + destino;
  }
  function iniciarLogin() {
    window.ingresar = ingresar;
    const formulario = $('formLogin');
    if (formulario) formulario.addEventListener('submit', (e) => { e.preventDefault(); ingresar(); });
    else on('btnIngresar', 'click', () => ingresar());
  }


  /* =======================================================
    6. ARRANQUE
    Cada página activa solo lo suyo: segmento (carpeta) → página (archivo).
  ======================================================= */
  const PAGINAS = {
    'estudiante': {
      'alerta': iniciarAlerta,
      'rutas': iniciarRutas,
      'reporte': iniciarReporte,
      'red-confianza': iniciarRedConfianza,
      'agregar-contacto': iniciarAgregarContacto,
      'historial': iniciarHistorialEstudiante,
      'canales-ayuda': iniciarCanalesAyuda,
      'configuracion': iniciarConfiguracionEstudiante,
      'patron-botones': iniciarPatronBotones,
      'tutorial-memoria': iniciarTutorialMemoria,
      'privacidad': iniciarPrivacidad,
      'perfil': iniciarPerfilEstudiante,
      'entrenamiento': iniciarEntrenamiento
    },
    'red-apoyo': {
      'centro-monitoreo': iniciarCentroMonitoreo,
      'sala-crisis': iniciarSalaCrisis,
      'historial-avisos': iniciarHistorialAvisos,
      'mi-cuenta': iniciarMiCuenta
    },
    'seguridad': {
      'bandeja-alerta': iniciarBandejaAlertas,
      'bandeja-alertas': iniciarBandejaAlertas,
      'mapa-perimetral': iniciarMapaPerimetral,
      'analitica': iniciarAnalitica,
      'historial': iniciarHistorialReportes
    },
    'publico': {
      'login': iniciarLogin
    }
  };

  function ejecutar(nombre, fn) {
    try { fn(); } catch (err) { console.error(`[EllaAlerta] Error en ${nombre}:`, err); }
  }

  function iniciar() {
    // Global (todas las pantallas; cada función comprueba que sus elementos existan)
    ejecutar('capas', iniciarCapas);
    ejecutar('menú', iniciarMenu);
    ejecutar('cerrar sesión', iniciarCerrarSesion);
    if (CTX.segmento === 'estudiante') actualizarInsigniaContactos();
    if (CTX.segmento === 'red-apoyo') sincronizarMenuApoyo();

    // Específico de la página actual
    const iniciarPagina = (PAGINAS[CTX.segmento] || {})[CTX.pagina];
    if (typeof iniciarPagina === 'function') ejecutar(`${CTX.segmento}/${CTX.pagina}`, iniciarPagina);

    // Agrega esta línea para la Sala de Crisis:
    if ($('lista-resp') || $('mapa-sala-crisis')) iniciarSalaCrisis();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();