// EllaAlerta - Script unificado
(function () {
  'use strict';

  // === PÁGINAS: todas las que cargan app.js (estudiante/, red-confianza/ y seguridad/) ===
  // Núcleo y utilidades
  const $ = (id) => document.getElementById(id);
  const qs = (sel, raiz) => (raiz || document).querySelector(sel);
  const qsa = (sel, raiz) => Array.from((raiz || document).querySelectorAll(sel));

  // Listener tolerante
  function on(destino, evento, fn, opciones) {
    const el = typeof destino === 'string' ? $(destino) : destino;
    if (!el) return false;
    el.addEventListener(evento, fn, opciones);
    return true;
  }

  // Escapar HTML
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Elegir elemento activo
  const elegir = (nodos, clase, elegido) => nodos.forEach((n) => n.classList.toggle(clase, n === elegido));

  // Iniciales de nombre
  const iniciales = (n) => String(n).trim().split(/\s+/).slice(0, 2)
    .map((w) => (w[0] || '').toUpperCase()).join('');

  // Contexto de página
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
    return { pagina, carpeta, segmento, raiz: segmento === 'publico' ? '' : '../', usuario: null };
  })();

  // Funciones globales

  // Almacenamiento local
  const CLAVES = {
    usuarios: 'ea_usuarios',
    sesion: 'ea_uid',
    contactos: 'ellaAlertaContacts',
    patron: 'ellaAlertaPattern',
    prefs: 'ellaAlertaPrefs',
    apoyoPerfil: 'ellaAlertaApoyoPerfil',
    apoyoEstado: 'ellaAlertaApoyoEstado',
    apoyoLlamadas: 'ellaAlertaApoyoLlamadas',
    segAtendidas: 'ellaAlertaSegAtendidas',
    codigos: 'ellaAlertaCodigos',
    invitaciones: 'ellaAlertaInvitaciones',
    vinculos: 'ellaAlertaVinculos',
    apoyoPrefs: 'ellaAlertaApoyoPrefs',
    segPrefs: 'ellaAlertaSegPrefs',
    historialPdf: 'ellaAlertaHistorialPDF'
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
      try { (sesion ? sessionStorage : localStorage).removeItem(clave); } catch (e) { }
    },
    async leerAsync(clave, sesion) {
      return this.leer(clave, sesion);
    },
    async guardarAsync(clave, valor, sesion) {
      return this.guardar(clave, valor, sesion);
    },
    async borrarAsync(clave, sesion) {
      return this.borrar(clave, sesion);
    }
  };

  const usarSupabase = () => !!(window.sb && window.EllaSupabase && window.EllaSupabase.configurado);

  // Capa de datos asíncrona conectada a Supabase (aislada por usuario autenticado)
  const Repositorio = {
    async obtenerAlertasCampus(campus) {
      if (usarSupabase()) {
        const { data, error } = await window.sb
          .from('alertas_sos')
          .select('*')
          .eq('campus', campus)
          .order('creado_en', { ascending: false });
        if (!error && Array.isArray(data)) {
          return data.map((a) => ({
            id: a.id,
            tipo: a.tipo,
            direccion: a.direccion,
            hora: new Date(a.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }),
            coords: `${a.lat}, ${a.lng}`,
            estado: a.estado
          }));
        }
        return [];
      }
      const base = ALERTAS_CAMPUS_BASE[campus] || ALERTAS_CAMPUS_BASE['san-miguel'];
      const atendidas = new Set(((await Almacen.leerAsync(CLAVES.segAtendidas, true)) || []).map(String));
      return base.map((a) => {
        const yaAtendida = a.estado === 'atendida' || atendidas.has(String(a.id));
        return { ...a, estado: yaAtendida ? 'atendida' : 'pendiente' };
      });
    },
    async marcarAlertaAtendida(id) {
      if (usarSupabase()) {
        const { error } = await window.sb
          .from('alertas_sos')
          .update({
            estado: 'atendida',
            atendida_por: CTX.usuario ? CTX.usuario.id : null,
            atendida_en: new Date().toISOString()
          })
          .eq('id', id);
        return !error;
      }
      const actuales = new Set(((await Almacen.leerAsync(CLAVES.segAtendidas, true)) || []).map(String));
      actuales.add(String(id));
      await Almacen.guardarAsync(CLAVES.segAtendidas, Array.from(actuales), true);
      return true;
    },
    async obtenerAnaliticaCampus() {
      if (usarSupabase()) {
        const { data, error } = await window.sb
          .from('casos_anonimizados')
          .select('*')
          .order('creado_en', { ascending: false });
        if (!error && Array.isArray(data)) {
          const casos = data.map((c) => ({
            id: c.codigo_caso,
            incidente: c.incidente,
            ubicacion: c.ubicacion,
            fecha: c.fecha,
            hora: c.hora,
            zona: c.zona,
            nivel: c.zona === 'Zona Roja' ? 'roja' : (c.zona === 'Zona Amarilla' ? 'amarilla' : 'verde')
          }));
          return {
            kpis: {
              total: String(casos.length),
              zonaCritica: casos.length ? casos[0].ubicacion : 'Sin registros',
              horaPico: casos.length ? '20:00 - 23:00' : '—'
            },
            casos
          };
        }
        return { kpis: { total: '0', zonaCritica: 'Sin registros', horaPico: '—' }, casos: [] };
      }
      return {
        kpis: { ...ANALITICA_BASE.kpis },
        casos: ANALITICA_BASE.casos.map((c) => ({ ...c }))
      };
    },
    async obtenerHistorialPDF() {
      if (usarSupabase()) {
        const { data, error } = await window.sb
          .from('reportes_pdf')
          .select('*')
          .order('creado_en', { ascending: false });
        if (!error && Array.isArray(data)) {
          return data.map((r) => ({
            id: r.id,
            nombre: r.nombre,
            fechaCorta: r.fecha_corta,
            mes: r.mes,
            filtro: r.filtro,
            peso: r.peso,
            snapshot: r.snapshot
          }));
        }
        return [];
      }
      const dinamicos = await Almacen.leerAsync(CLAVES.historialPdf);
      return Array.isArray(dinamicos) ? dinamicos : [];
    },
    async guardarHistorialPDF(registro) {
      if (usarSupabase()) {
        const { data } = await window.sb.from('reportes_pdf').insert({
          generado_por: CTX.usuario ? CTX.usuario.id : null,
          campus: 'san-miguel',
          nombre: registro.nombre,
          fecha_corta: registro.fechaCorta,
          mes: registro.mes,
          filtro: registro.filtro,
          peso: registro.peso,
          snapshot: registro.snapshot
        }).select().single();
        if (data) registro.id = data.id;
        return registro;
      }
      const lista = await this.obtenerHistorialPDF();
      lista.unshift(registro);
      await Almacen.guardarAsync(CLAVES.historialPdf, lista);
      return registro;
    },
    async obtenerContactos() {
      if (usarSupabase()) {
        if (!CTX.usuario) return [];
        const { data, error } = await window.sb
          .from('contactos_confianza')
          .select('*')
          .eq('estudiante_id', CTX.usuario.id)
          .order('creado_en', { ascending: true });
        if (!error && Array.isArray(data)) {
          return data.map((c) => ({
            id: c.id,
            initial: (c.nombre_contacto[0] || '?').toUpperCase(),
            name: c.nombre_contacto,
            permission: c.nivel_permiso,
            status: c.estado,
            phone: c.canal_contacto || ''
          }));
        }
        return [];
      }
      return cargarContactos();
    },
    async agregarContacto(contacto) {
      if (usarSupabase() && CTX.usuario) {
        const { data, error } = await window.sb
          .from('contactos_confianza')
          .insert({
            estudiante_id: CTX.usuario.id,
            nombre_contacto: contacto.name,
            relacion: contacto.relacion || 'Familiar',
            canal_contacto: contacto.phone,
            nivel_permiso: contacto.permission,
            estado: contacto.status || 'Pendiente'
          })
          .select()
          .single();
        if (!error && data) {
          return {
            id: data.id,
            initial: (data.nombre_contacto[0] || '?').toUpperCase(),
            name: data.nombre_contacto,
            permission: data.nivel_permiso,
            status: data.estado,
            phone: data.canal_contacto || ''
          };
        }
        return null;
      }
      const lista = cargarContactos();
      lista.push(contacto);
      guardarContactos(lista);
      return contacto;
    },
    async actualizarContacto(id, cambios) {
      if (usarSupabase() && CTX.usuario) {
        const { error } = await window.sb
          .from('contactos_confianza')
          .update({
            nombre_contacto: cambios.name,
            nivel_permiso: cambios.permission,
            estado: cambios.status
          })
          .eq('id', id)
          .eq('estudiante_id', CTX.usuario.id);
        return !error;
      }
      const lista = cargarContactos().map((c) => String(c.id) !== String(id) ? c : { ...c, ...cambios });
      guardarContactos(lista);
      return true;
    },
    async eliminarContacto(id) {
      if (usarSupabase() && CTX.usuario) {
        const { error } = await window.sb
          .from('contactos_confianza')
          .delete()
          .eq('id', id)
          .eq('estudiante_id', CTX.usuario.id);
        return !error;
      }
      const lista = cargarContactos().filter((c) => String(c.id) !== String(id));
      guardarContactos(lista);
      return true;
    },
    async obtenerHistorialEstudiante() {
      if (usarSupabase()) {
        if (!CTX.usuario) return [];
        const [resAlertas, resReportes] = await Promise.all([
          window.sb.from('alertas_sos').select('*').eq('estudiante_id', CTX.usuario.id).order('creado_en', { ascending: false }),
          window.sb.from('reportes_preventivos').select('*').eq('estudiante_id', CTX.usuario.id).order('creado_en', { ascending: false })
        ]);
        const items = [];
        if (!resAlertas.error && Array.isArray(resAlertas.data)) {
          resAlertas.data.forEach((a) => {
            const est = a.estado === 'atendida' ? 'Finalizada' : (a.estado === 'cancelada' ? 'Cancelada' : 'Pendiente');
            const f = new Date(a.creado_en);
            const fechaStr = isNaN(f) ? '' : f.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }) + ' - ' + f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
            items.push({
              id: a.id,
              creado_en: a.creado_en,
              tipo: 'alerta',
              categoria: 'Alerta SOS',
              titulo: `Alerta SOS / ${a.tipo}`,
              lugar: a.direccion,
              fecha: fechaStr,
              estado: est,
              insignia: est.toLowerCase()
            });
          });
        }
        if (!resReportes.error && Array.isArray(resReportes.data)) {
          resReportes.data.forEach((r) => {
            const est = r.estado || 'Registrada';
            const f = new Date(r.creado_en);
            const fechaStr = isNaN(f) ? '' : f.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }) + ' - ' + f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
            items.push({
              id: r.id,
              creado_en: r.creado_en,
              tipo: 'reporte',
              categoria: 'Reporte',
              titulo: `Reporte / ${r.tipo}`,
              lugar: r.ubicacion,
              fecha: fechaStr,
              estado: est,
              insignia: est.toLowerCase().replace(/\s+/g, '-')
            });
          });
        }
        return items.sort((a, b) => new Date(b.creado_en || 0) - new Date(a.creado_en || 0));
      }
      return null;
    },
    async registrarAlertaSOS(payload) {
      if (usarSupabase() && CTX.usuario) {
        const { data, error } = await window.sb
          .from('alertas_sos')
          .insert({
            estudiante_id: CTX.usuario.id,
            campus: payload.campus || 'san-miguel',
            tipo: payload.tipo,
            direccion: payload.direccion || 'Campus UPC San Miguel',
            lat: payload.lat || -12.0768,
            lng: payload.lng || -77.0935,
            bateria: payload.bateria || 85,
            estado: 'pendiente'
          })
          .select()
          .single();
        return !error ? data : null;
      }
      return null;
    },
    async cancelarAlertaSOS(id) {
      if (usarSupabase() && CTX.usuario && id) {
        await window.sb
          .from('alertas_sos')
          .update({ estado: 'cancelada' })
          .eq('id', id)
          .eq('estudiante_id', CTX.usuario.id);
      }
    },
    async crearReportePreventivo(payload) {
      if (usarSupabase() && CTX.usuario) {
        const { data, error } = await window.sb
          .from('reportes_preventivos')
          .insert({
            estudiante_id: CTX.usuario.id,
            campus: payload.campus || 'san-miguel',
            tipo: payload.tipo,
            ubicacion: payload.ubicacion,
            detalles: payload.detalles || null,
            lat: payload.lat || -12.0768,
            lng: payload.lng || -77.0935,
            es_anonimo: payload.es_anonimo !== false,
            zona_riesgo: 'Zona Amarilla',
            estado: 'Registrada'
          })
          .select()
          .single();
        return !error ? data : null;
      }
      return null;
    },
    async obtenerPersonasVinculadasApoyo() {
      if (usarSupabase()) {
        if (!CTX.usuario) return [];
        const { data: vinculos, error } = await window.sb
          .from('contactos_confianza')
          .select('id, estudiante_id, apodo_estudiante, relacion, estado, creado_en, estudiante:perfiles!contactos_confianza_estudiante_id_fkey(id, nombre, telefono, sede)')
          .eq('apoyo_id', CTX.usuario.id)
          .eq('estado', 'Activo');
        if (error || !Array.isArray(vinculos) || !vinculos.length) return [];

        const estIds = vinculos.map((v) => v.estudiante_id);
        const [resTray, resEv] = await Promise.all([
          window.sb.from('trayectos').select('*').in('estudiante_id', estIds).order('iniciado_en', { ascending: false }),
          window.sb.from('eventos_trayecto').select('*').in('estudiante_id', estIds).order('creado_en', { ascending: false })
        ]);
        const trayectos = (!resTray.error && Array.isArray(resTray.data)) ? resTray.data : [];
        const eventos = (!resEv.error && Array.isArray(resEv.data)) ? resEv.data : [];

        return vinculos.map((v) => {
          const est = v.estudiante || {};
          const nombre = v.apodo_estudiante || est.nombre || 'Estudiante';
          const trayecto = trayectos.find((t) => t.estudiante_id === v.estudiante_id && (t.estado === 'en_trayecto' || t.estado === 'detenido'))
            || trayectos.find((t) => t.estudiante_id === v.estudiante_id);
          const evs = eventos.filter((e) => e.estudiante_id === v.estudiante_id).slice(0, 5);
          const enTrayecto = trayecto && (trayecto.estado === 'en_trayecto' || trayecto.estado === 'detenido');

          return {
            id: v.estudiante_id,
            nombre,
            estado: enTrayecto ? 'trayecto' : 'casa',
            destino: trayecto ? trayecto.destino_nombre : (est.sede || 'Sin trayecto activo'),
            linea: enTrayecto ? `Hacia ${trayecto.destino_nombre}` : 'Sin trayectos activos',
            bateria: trayecto ? trayecto.bateria : null,
            eta: trayecto ? trayecto.eta : null,
            telefono: est.telefono || null,
            coords: trayecto && trayecto.actual_lat ? [trayecto.actual_lat, trayecto.actual_lng] : (trayecto ? [trayecto.origen_lat, trayecto.origen_lng] : null),
            destinoCoords: trayecto && trayecto.destino_lat ? [trayecto.destino_lat, trayecto.destino_lng] : null,
            ruta: Array.isArray(trayecto && trayecto.ruta_geojson) && trayecto.ruta_geojson.length > 1 ? trayecto.ruta_geojson : null,
            aviso: trayecto && trayecto.aviso_actual
              ? { tipo: trayecto.estado === 'detenido' ? 'detencion' : 'llegada', texto: trayecto.aviso_actual }
              : { tipo: 'info', texto: `Vinculada${v.relacion ? ` · ${v.relacion}` : ''}` },
            actividad: evs.length ? evs.map((ev) => ({
              hora: new Date(ev.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }),
              texto: ev.descripcion
            })) : [{
              hora: new Date(v.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }),
              texto: `Vínculo activo con ${nombre}`
            }]
          };
        });
      }
      return cargarPersonasVinculadas();
    },
    async obtenerInvitacionesApoyo() {
      if (usarSupabase()) {
        if (!CTX.usuario) return [];
        const { data, error } = await window.sb
          .from('contactos_confianza')
          .select('id, estudiante_id, nombre_contacto, apodo_estudiante, relacion, estado, estudiante:perfiles!contactos_confianza_estudiante_id_fkey(nombre)')
          .eq('apoyo_id', CTX.usuario.id)
          .eq('estado', 'Pendiente');
        if (!error && Array.isArray(data)) {
          return data.map((inv) => ({
            id: inv.id,
            nombre: (inv.estudiante && inv.estudiante.nombre) || inv.apodo_estudiante || inv.nombre_contacto || 'Estudiante'
          }));
        }
        return [];
      }
      return cargarInvitaciones();
    },
    async obtenerAvisosApoyo() {
      if (usarSupabase()) {
        if (!CTX.usuario) return [];
        const { data: vinculos } = await window.sb
          .from('contactos_confianza')
          .select('estudiante_id')
          .eq('apoyo_id', CTX.usuario.id)
          .eq('estado', 'Activo');
        const estIds = Array.isArray(vinculos) ? vinculos.map((v) => v.estudiante_id) : [];
        if (!estIds.length) return [];
        const { data, error } = await window.sb
          .from('eventos_trayecto')
          .select('*')
          .in('estudiante_id', estIds)
          .order('creado_en', { ascending: false })
          .limit(30);
        if (!error && Array.isArray(data)) {
          return data.map((e) => ({
            tipo: e.tipo || 'trayecto',
            color: e.color || 'azul',
            texto: e.descripcion,
            hora: new Date(e.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
          }));
        }
        return [];
      }
      return AVISOS;
    },
    async obtenerCasosActivosApoyo() {
      if (usarSupabase()) {
        if (!CTX.usuario) return [];
        const { data: vinculos } = await window.sb
          .from('contactos_confianza')
          .select('estudiante_id, estudiante:perfiles!contactos_confianza_estudiante_id_fkey(nombre)')
          .eq('apoyo_id', CTX.usuario.id)
          .eq('estado', 'Activo');
        if (!Array.isArray(vinculos) || !vinculos.length) return [];
        const mapaNombres = {};
        vinculos.forEach((v) => { mapaNombres[v.estudiante_id] = (v.estudiante && v.estudiante.nombre) || 'Estudiante'; });
        const estIds = Object.keys(mapaNombres);

        const [resAlertas, resTray] = await Promise.all([
          window.sb.from('alertas_sos').select('*').in('estudiante_id', estIds).eq('estado', 'pendiente').order('creado_en', { ascending: false }),
          window.sb.from('trayectos').select('*').in('estudiante_id', estIds).in('estado', ['en_trayecto', 'detenido']).order('iniciado_en', { ascending: false })
        ]);
        const casos = [];
        if (!resAlertas.error && Array.isArray(resAlertas.data)) {
          resAlertas.data.forEach((a) => {
            casos.push({
              id: `alerta-${a.id}`,
              nombre: mapaNombres[a.estudiante_id] || 'Estudiante',
              distrito: a.campus || 'UPC',
              ubicacion: a.direccion,
              coords: [a.lat, a.lng],
              estado: 'peligro',
              etiqueta: `SOS · ${a.tipo}`,
              bateria: a.bateria != null ? `${a.bateria}%` : '—',
              hora: new Date(a.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
            });
          });
        }
        if (!resTray.error && Array.isArray(resTray.data)) {
          resTray.data.forEach((t) => {
            casos.push({
              id: `tray-${t.id}`,
              nombre: mapaNombres[t.estudiante_id] || 'Estudiante',
              distrito: t.campus || 'UPC',
              ubicacion: `Hacia ${t.destino_nombre}`,
              coords: [t.actual_lat || t.origen_lat, t.actual_lng || t.origen_lng],
              estado: t.estado === 'detenido' ? 'peligro' : 'movimiento',
              etiqueta: t.estado === 'detenido' ? 'Detención detectada' : 'Trayecto Activo',
              bateria: t.bateria != null ? `${t.bateria}%` : '—',
              hora: new Date(t.iniciado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })
            });
          });
        }
        return casos;
      }
      return null;
    },
    async obtenerAlertaActivaCrisis() {
      if (usarSupabase()) {
        if (!CTX.usuario) return null;
        const { data: vinculos } = await window.sb
          .from('contactos_confianza')
          .select('estudiante_id, estudiante:perfiles!contactos_confianza_estudiante_id_fkey(nombre)')
          .eq('apoyo_id', CTX.usuario.id)
          .eq('estado', 'Activo');
        if (!Array.isArray(vinculos) || !vinculos.length) return null;
        const mapaNombres = {};
        vinculos.forEach((v) => { mapaNombres[v.estudiante_id] = (v.estudiante && v.estudiante.nombre) || 'Estudiante'; });
        const estIds = Object.keys(mapaNombres);

        const { data: alertas } = await window.sb
          .from('alertas_sos')
          .select('*')
          .in('estudiante_id', estIds)
          .eq('estado', 'pendiente')
          .order('creado_en', { ascending: false })
          .limit(1);
        if (!Array.isArray(alertas) || !alertas.length) return null;
        const a = alertas[0];
        const { data: resps } = await window.sb
          .from('respuestas_crisis')
          .select('*, contacto:perfiles!respuestas_crisis_contacto_id_fkey(nombre)')
          .eq('alerta_id', a.id);
        return {
          alerta: {
            id: a.id,
            victima: mapaNombres[a.estudiante_id] || 'Estudiante',
            lat: a.lat,
            lng: a.lng,
            tipo: a.tipo,
            direccion: a.direccion,
            hora: new Date(a.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }),
            bateria: a.bateria != null ? `${a.bateria}%` : '—'
          },
          respuestas: Array.isArray(resps) ? resps : []
        };
      }
      return 'demo';
    }
  };

  // Notificación toast
  let temporizadorToast;
  function mostrarToast(mensaje, ms) {
    let t = $('notificacionGlobal');
    if (!t) {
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

  // === PÁGINAS: canales-ayuda.html, privacidad.html, red-confianza.html, reporte.html, seguridad/historial.html ===
  // Modales y capas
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
  // Enlazar modal
  function enlazarModal(idAbrir, idCerrar, idModal) {
    on(idAbrir, 'click', () => abrirModal(idModal));
    on(idCerrar, 'click', () => cerrarModal(idModal));
  }

  // === PÁGINAS: todas las que cargan app.js (estudiante/, red-confianza/ y seguridad/) ===
  // Cerrar capas con Esc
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

  // === PÁGINAS: todas las que tienen menú lateral (todas excepto entrenamiento.html) ===
  // Menú lateral
  function iniciarMenu() {
    const entorno = qs('.entorno-estudiante');
    const boton = $('btnMenu');
    if (!entorno || !boton) return;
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

  // === PÁGINAS: todas las internas (estudiante/, red-confianza/ y seguridad/) ===
  // Guardián de sesión y control de acceso por rol
  const SEGMENTO_POR_ROL = {
    estudiante: 'estudiante',
    apoyo: 'red-apoyo',
    seguridad: 'seguridad'
  };

  const INICIO_POR_ROL = {
    estudiante: 'estudiante/rutas.html',
    apoyo: 'red-confianza/monitoreo-en-vivo.html',
    seguridad: 'seguridad/bandeja-alerta.html'
  };

  async function verificarSesion() {
    if (CTX.segmento === 'publico') return null;

    let usuario = null;

    if (usarSupabase()) {
      try {
        const { data: { session } } = await window.sb.auth.getSession();
        if (session) {
          const { data: perfil } = await window.sb
            .from('perfiles')
            .select('*')
            .eq('id', session.user.id)
            .single();
          if (perfil && perfil.activo) {
            usuario = {
              id: session.user.id,
              correo: session.user.email,
              nombre: perfil.nombre,
              rol: perfil.rol,
              activo: perfil.activo,
              primerIngreso: !!perfil.primer_ingreso,
              datos: perfil.datos || {}
            };
          }
        }
      } catch (e) { usuario = null; }
    } else {
      // Modo demo (sessionStorage + localStorage)
      try {
        const uid = sessionStorage.getItem(CLAVES.sesion);
        const lista = Almacen.leer(CLAVES.usuarios);
        if (uid && Array.isArray(lista)) {
          usuario = lista.find((u) => u.id === uid && u.activo) || null;
        }
      } catch (e) { usuario = null; }
    }

    // Sin sesión activa -> redirigir al login
    if (!usuario) {
      location.replace(CTX.raiz + 'login.html');
      return null;
    }

    // Sesión activa pero carpeta no corresponde al rol -> redirigir a su inicio
    if (SEGMENTO_POR_ROL[usuario.rol] !== CTX.segmento) {
      const destino = INICIO_POR_ROL[usuario.rol] || 'index.html';
      location.replace(CTX.raiz + destino);
      return null;
    }

    CTX.usuario = usuario;
    return usuario;
  }

  // Persistir cambios del perfil activo en almacenamiento local (y preparar Supabase)
  async function actualizarUsuarioLocal(cambios) {
    if (!CTX.usuario) return null;
    const datosActualizados = cambios.datos
      ? { ...(CTX.usuario.datos || {}), ...cambios.datos }
      : (CTX.usuario.datos || {});
    CTX.usuario = { ...CTX.usuario, ...cambios, datos: datosActualizados };

    if (usarSupabase()) {
      await window.sb.from('perfiles').update({
        nombre: CTX.usuario.nombre,
        telefono: CTX.usuario.datos.telefonoEstudiante || CTX.usuario.datos.tel || CTX.usuario.datos.telefonoSeguridad || null,
        relacion: CTX.usuario.datos.rel || null,
        datos: CTX.usuario.datos
      }).eq('id', CTX.usuario.id);
    }

    const lista = Almacen.leer(CLAVES.usuarios);
    if (Array.isArray(lista)) {
      const idx = lista.findIndex((u) => u.id === CTX.usuario.id);
      if (idx !== -1) {
        lista[idx] = { ...lista[idx], ...CTX.usuario };
        Almacen.guardar(CLAVES.usuarios, lista);
      }
    }
    return CTX.usuario;
  }

  // Sincronizar menú lateral y encabezados con el usuario logueado en los 3 segmentos
  function sincronizarMenuUsuario() {
    const u = CTX.usuario;
    if (!u) return;

    if (CTX.segmento === 'estudiante') {
      const primerNombre = u.nombre.trim().split(/\s+/)[0] || u.nombre;
      const sede = (u.datos && u.datos.sedeEstudiante) || 'UPC San Miguel';
      qsa('.barra-lateral .usuario-nombre').forEach((n) => { n.textContent = primerNombre; });
      qsa('.barra-lateral .usuario-avatar').forEach((a) => { a.textContent = iniciales(u.nombre); });
      qsa('.barra-lateral .usuario-campus').forEach((c) => { c.textContent = sede; });

      if (CTX.pagina === 'rutas') {
        const saludo = qs('.pagina-titulo');
        if (saludo) saludo.textContent = `Hola, ${primerNombre}`;
        const antetitulo = qs('.pagina-antetitulo');
        if (antetitulo) antetitulo.textContent = `${sede} · Monitoreo Activo`;
      }
    } else if (CTX.segmento === 'red-apoyo') {
      sincronizarMenuApoyo();
    } else if (CTX.segmento === 'seguridad') {
      const sedeSeg = (u.datos && u.datos.sedeSeguridad) || 'Seguridad UPC';
      qsa('.barra-lateral .usuario-nombre').forEach((n) => { n.textContent = u.nombre; });
      qsa('.barra-lateral .usuario-avatar').forEach((a) => { a.textContent = iniciales(u.nombre); });
      qsa('.barra-lateral .usuario-campus').forEach((c) => { c.textContent = sedeSeg; });

      if (CTX.pagina === 'configuracion') {
        const sub = qs('.pagina-subtitulo');
        if (sub) sub.textContent = sedeSeg;
      }
    }
  }

  // Cerrar sesión
  function iniciarCerrarSesion() {
    const botones = qsa('#btnCerrarSesion');
    botones.forEach((b) => {
      b.removeAttribute('onclick');
      b.addEventListener('click', async () => {
        mostrarToast('Cerrando sesión...');

        if (usarSupabase()) {
          try { await window.sb.auth.signOut(); } catch (e) {}
        }

        [CLAVES.apoyoEstado, CLAVES.apoyoLlamadas, CLAVES.segAtendidas, CLAVES.sesion].forEach((k) => Almacen.borrar(k, true));
        CTX.usuario = null;

        setTimeout(() => { location.href = b.dataset.destino || (CTX.raiz + 'index.html'); }, 900);
      });
    });
  }

  // === PÁGINAS: rutas.html, monitoreo-en-vivo.html, centro-avisos.html, sala-crisis.html, bandeja-alerta.html, mapa-perimetral.html ===
  // Crear mapa Leaflet
  function crearMapa(idContenedor, centro, zoom) {
    if (!$(idContenedor)) return null;
    if (typeof L === 'undefined') {
      mostrarToast('No se pudo cargar el mapa. Revisa tu conexión.');
      return null;
    }
    const mapa = L.map(idContenedor).setView(centro, zoom);
    
    // Capa base del mapa
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: '&copy; Esri &mdash; Source: Esri, iPC, NAVTEQ, USGS, Intermap, METI, NRCAN, TomTom'
    }).addTo(mapa);
    
    return mapa;
  }

  // === PÁGINAS: bandeja-alerta.html, sala-crisis.html ===
  // Refrescar tamaño del mapa
  const refrescarMapa = (mapa) => { if (mapa) setTimeout(() => mapa.invalidateSize(), 100); };

  // Helpers de UI
  // === PÁGINAS: alerta.html, entrenamiento.html ===
  // Vibración del dispositivo
  function vibrar(ms) {
    const prefs = Almacen.leer(CLAVES.prefs) || {};
    if (prefs.vibracion === false) return;
    if (navigator.vibrate) navigator.vibrate(ms);
  }

  // === PÁGINAS: bandeja-alerta.html, estudiante/historial.html, centro-avisos.html ===
  // Marcar filtro activo
  function marcarFiltroActivo(botones, activo) {
    botones.forEach((b) => {
      const es = b === activo;
      b.classList.toggle('btn-primario', es);
      b.classList.toggle('btn-secundario', !es);
      b.setAttribute('aria-pressed', String(es));
    });
  }

  // === PÁGINAS: patron-botones.html, tutorial-memoria.html ===
  // Llenar ranuras
  function llenarRanuras(ranuras, secuencia, ajustarAncho) {
    ranuras.forEach((r, i) => {
      const t = secuencia[i] || '';
      r.textContent = t;
      r.classList.toggle('completada', !!t);
      if (ajustarAncho) {
        r.style.width = t ? 'auto' : '50px';
        r.style.padding = t ? '0 16px' : '';
      }
    });
  }


  // Segmento estudiante

  // === PÁGINAS: agregar-contacto.html, red-confianza.html ===
  // Datos del estudiante
  const CONTACTOS_BASE = [
    { id: 1, initial: 'M', name: 'Mamá (Mariana)', permission: 'Primera Respuesta', status: 'Activo', phone: '+51 999 112 233' },
    { id: 2, initial: 'Y', name: 'Kelly (Hermana)', permission: 'Alertas + Trayectos', status: 'Activo', phone: '+51 988 445 566' },
    { id: 3, initial: 'A', name: 'Araceli (Compañera)', permission: 'Solo Alertas', status: 'Pendiente', phone: '+51 977 889 900' }
  ];
  // Cargar contactos
  const cargarContactos = () => {
    const g = Almacen.leer(CLAVES.contactos);
    return Array.isArray(g) ? g : CONTACTOS_BASE.map((c) => ({ ...c }));
  };

  // === PÁGINAS: todas las de estudiante/ con menú lateral (todas excepto entrenamiento.html) ===
  // Insignia de contactos
  async function actualizarInsigniaContactos() {
    const el = $('insigniaContactosLateral');
    const g = usarSupabase() ? await Repositorio.obtenerContactos() : Almacen.leer(CLAVES.contactos);
    const activos = Array.isArray(g) ? g.filter((c) => c.status === 'Activo').length : 0;
    if (el) el.textContent = activos;
    if (CTX.pagina === 'rutas') {
      const pildora = qs('.encabezado-estado-pildora span:last-child');
      if (pildora) {
        pildora.textContent = activos > 0
          ? `Red de Confianza activa (${activos} ${activos === 1 ? 'contacto' : 'contactos'})`
          : 'Sin contactos activos en tu Red';
      }
    }
  }

  // === PÁGINAS: agregar-contacto.html, red-confianza.html ===
  // Guardar contactos
  function guardarContactos(lista) {
    Almacen.guardar(CLAVES.contactos, lista);
    actualizarInsigniaContactos();
  }

  // === PÁGINAS: agregar-contacto.html, gestion-invitaciones.html ===
  // Códigos de vinculación (demo: se guardan en localStorage; en producción los valida el servidor)
  const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  // Código de prueba siempre válido: simula una invitación de una estudiante
  const CODIGOS_DEMO = [{ codigo: 'EA-DEMO24', tipo: 'estudiante', nombre: 'Camila R.', tel: '' }];
  const normalizarCodigo = (t) => String(t || '').toUpperCase().replace(/\s+/g, '');
  const cargarCodigos = () => {
    const g = Almacen.leer(CLAVES.codigos);
    return Array.isArray(g) ? g : [];
  };

  // Generar un código nuevo a nombre de quien invita (tipo: 'estudiante' o 'apoyo')
  function generarCodigoVinculo(tipo, nombre, tel) {
    const lista = cargarCodigos();
    let codigo;
    do {
      codigo = 'EA-' + Array.from({ length: 6 }, () => ALFABETO_CODIGO[Math.floor(Math.random() * ALFABETO_CODIGO.length)]).join('');
    } while (lista.some((c) => c.codigo === codigo));
    lista.push({ codigo, tipo, nombre, tel: tel || '', usado: false, creado: Date.now() });
    Almacen.guardar(CLAVES.codigos, lista);
    return codigo;
  }

  // Canjear un código recibido: debe ser del otro perfil y no haberse usado. Devuelve { registro } o { error }
  function canjearCodigoVinculo(texto, tipoEmisor) {
    const codigo = normalizarCodigo(texto);
    if (!codigo) return { error: 'Escribe el código que recibiste.' };
    if (!/^EA-[A-Z0-9]{4,8}$/.test(codigo)) return { error: 'El código no tiene un formato válido (ej. EA-K7M2QX).' };
    const lista = cargarCodigos();
    const guardado = lista.find((c) => c.codigo === codigo);
    const registro = guardado || CODIGOS_DEMO.find((c) => c.codigo === codigo);
    if (!registro) return { error: 'No encontramos ese código. Revisa que esté bien escrito.' };
    if (registro.tipo !== tipoEmisor) {
      return { error: tipoEmisor === 'estudiante'
        ? 'Ese código es de una persona de apoyo. Pídele uno a la estudiante que quieres acompañar.'
        : 'Ese código es de una estudiante. Pídele uno a la persona de apoyo que quieres agregar.' };
    }
    if (registro.usado) return { error: 'Ese código ya fue utilizado.' };
    if (guardado) guardado.usado = true;
    else lista.push({ ...registro, usado: true });
    Almacen.guardar(CLAVES.codigos, lista);
    return { registro };
  }

  // Enlaza los dos bloques de código (ingresar / generar). Los usan estudiante y red de apoyo
  function iniciarBloquesCodigo(cfg) {
    const entrada = $('entradaCodigoInvitacion'), bloque = $('bloqueCodigoGenerado'), texto = $('codigoGenerado');
    if (!entrada || !bloque || !texto || !$('btnVincularCodigo') || !$('btnGenerarCodigo')) return;

    const vincular = async () => {
      if (usarSupabase()) {
        const codigo = normalizarCodigo(entrada.value);
        if (!codigo) {
          entrada.setAttribute('aria-invalid', 'true');
          return mostrarToast('Escribe el código que recibiste.');
        }
        const { data, error } = await window.sb.rpc('canjear_codigo_vinculo', {
          p_codigo: codigo,
          p_apodo: null,
          p_parentesco: 'Familiar'
        });
        if (error || (data && data.error)) {
          entrada.setAttribute('aria-invalid', 'true');
          return mostrarToast((data && data.error) || (error && error.message) || 'No se pudo vincular el código.');
        }
        entrada.removeAttribute('aria-invalid');
        entrada.value = '';
        cfg.alVincular({ nombre: data.nombre || 'Contacto', tel: data.tel || '' }, true);
        return;
      }
      const r = canjearCodigoVinculo(entrada.value, cfg.emisor);
      entrada.setAttribute('aria-invalid', String(!!r.error));
      if (r.error) return mostrarToast(r.error);
      entrada.value = '';
      cfg.alVincular(r.registro, false);
    };
    on(entrada, 'input', () => entrada.removeAttribute('aria-invalid'));
    on(entrada, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); vincular(); } });
    on('btnVincularCodigo', 'click', vincular);

    on('btnGenerarCodigo', 'click', async () => {
      if (usarSupabase() && CTX.usuario) {
        let codigo;
        let guardado = false;
        for (let i = 0; i < 5 && !guardado; i++) {
          codigo = 'EA-' + Array.from({ length: 6 }, () => ALFABETO_CODIGO[Math.floor(Math.random() * ALFABETO_CODIGO.length)]).join('');
          const { error } = await window.sb.from('codigos_vinculacion').insert({
            codigo,
            emisor_id: CTX.usuario.id,
            tipo_emisor: cfg.propietario,
            nombre_emisor: cfg.nombre(),
            telefono_emisor: cfg.tel ? cfg.tel() : ''
          });
          if (!error) guardado = true;
        }
        if (!guardado) return mostrarToast('No se pudo generar el código en este momento.');
        texto.textContent = codigo;
        bloque.hidden = false;
        mostrarToast(`Código ${codigo} generado. Compártelo con quien quieras vincular.`);
        return;
      }
      const codigo = generarCodigoVinculo(cfg.propietario, cfg.nombre(), cfg.tel ? cfg.tel() : '');
      texto.textContent = codigo;
      bloque.hidden = false;
      mostrarToast(`Código ${codigo} generado. Compártelo con quien quieras vincular.`);
    });
    on('btnCopiarCodigo', 'click', async () => {
      try { await navigator.clipboard.writeText(texto.textContent); mostrarToast('Código copiado'); }
      catch (e) { mostrarToast('Copia el código manualmente: ' + texto.textContent); }
    });
  }

  // === PÁGINA: alerta.html ===
  // Alerta SOS y camuflaje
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
          Repositorio.registrarAlertaSOS({
            campus: 'san-miguel',
            tipo: emergencia,
            direccion: (CTX.usuario && CTX.usuario.datos && CTX.usuario.datos.sedeEstudiante) || 'UPC San Miguel',
            lat: -12.0768,
            lng: -77.0935
          }).then((reg) => { if (reg) btn.dataset.alertaId = reg.id; });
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
    // Activar SOS con teclado
    btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) empezar(e); });
    btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') soltar(); });
    btn.addEventListener('blur', soltar);

    on(cancelar, 'click', async () => {
      activada = false;
      btn.classList.remove('activada');
      pintar(0, TEXTO_REPOSO);
      cancelar.style.display = 'none';
      if (btn.dataset.alertaId) {
        await Repositorio.cancelarAlertaSOS(btn.dataset.alertaId);
        delete btn.dataset.alertaId;
      }
      mostrarToast('Alerta SOS cancelada');
    });

    // Modo camuflaje
    const capa = $('capaCamuflaje'), pantalla = $('pantallaCalculadora');
    on('btnActivarCamuflaje', 'click', () => { if (capa) capa.classList.add('abierto'); });
    on('btnSalirCamuflaje', 'click', () => { if (capa) capa.classList.remove('abierto'); });

    let expr = '';
    const evaluar = (e) => {
      if (!e) return '0';
      if (!/^[\d+\-*/.]+$/.test(e)) return '';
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

  // === PÁGINA: rutas.html ===
  // Rutas y trayecto seguro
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
    let capaMarcadoresSeguros = null;
    let destinoSeleccionado = false;

    const origen = [-12.0768, -77.0935];

    // Crear iconos Leaflet
    const crearIcono = (clase, svg) => L.divIcon({ 
        className: `marcador-personalizado ${clase}`, html: svg, iconSize: [32, 32], iconAnchor: [16, 16] 
    });

    // Mapa Leaflet - Rutas
    if ($('mapa-rutas-estudiante')) {
        mapaEstudiante = crearMapa('mapa-rutas-estudiante', origen, 16);
        
        const svgOrigen = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path></svg>`;
        L.marker(origen, { icon: crearIcono('marcador-origen', svgOrigen) }).addTo(mapaEstudiante).bindPopup("<b>UPC San Miguel</b>");
        
        capaMarcadoresSeguros = L.layerGroup().addTo(mapaEstudiante);

        cargarPuntosSeguros(origen[0], origen[1]);
    }

    // Overpass - Puntos seguros
    async function cargarPuntosSeguros(lat, lng) {
        if (!listaPuntosHTML || !mapaEstudiante) return;
        
        listaPuntosHTML.innerHTML = '<p style="font-size: 0.85rem; color: var(--color-texto-secundario);">Buscando lugares seguros cercanos (1km)...</p>';
        capaMarcadoresSeguros.clearLayers();

        try {
            const query = `[out:json][timeout:10];(node["amenity"~"police|hospital|clinic|pharmacy"](around:1000,${lat},${lng}););out 4;`;
            const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
            
            const resp = await fetch(url);
            const data = await resp.json();

            listaPuntosHTML.innerHTML = '';

            if (!data.elements || data.elements.length === 0) {
                listaPuntosHTML.innerHTML = '<p style="font-size: 0.85rem; color: var(--color-texto-secundario);">No se encontraron puntos seguros reportados en esta zona.</p>';
                return;
            }

            // Ordenar por distancia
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

            // Renderizar lista y marcadores
            const marcadoresInteractivos = {};

            lugares.forEach(p => {
                const esComercial = p.tipo === 'comercial';
                const claseIcono = esComercial ? 'aviso' : 'exito';
                const claseMarcador = esComercial ? 'marcador-punto-comercial' : 'marcador-punto-seguro';
                const nombreMostrar = p.id === 'Establecimiento Seguro' ? (esComercial ? 'Farmacia / Botica' : 'Centro de Salud / Seguridad') : p.id;
                
                const svgLista = esComercial 
                    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 9l2-5h14l2 5"></path><path d="M4 9v11h16V9"></path></svg>`
                    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`;
                
                // Agregar a lista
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
                
                // Agregar marcador
                const m = L.marker([p.lat, p.lng], { icon: crearIcono(claseMarcador, svgLista) })
                           .addTo(capaMarcadoresSeguros)
                           .bindPopup(`<b>${esc(nombreMostrar)}</b><br>A ${p.distancia} m.`);
                
                marcadoresInteractivos[nombreMostrar] = m;

                // Lista y mapa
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

    
    // OSRM - Rutas reales
    async function calcularRutasOSRM(destinoLat, destinoLng, nombreDestino) {
        try {
            const lon1 = origen[1], lat1 = origen[0];
            const lon2 = destinoLng, lat2 = destinoLat;

            const origenStr = `${lon1},${lat1}`;
            const destinoStr = `${lon2},${lat2}`;

            // Ruta corta
            const urlCorta = `https://router.project-osrm.org/route/v1/foot/${origenStr};${destinoStr}?geometries=geojson`;
            const respCorta = await fetch(urlCorta);
            const dataCorta = await respCorta.json();

            // Desvío ruta iluminada
            const midLon = (lon1 + lon2) / 2;
            const midLat = (lat1 + lat2) / 2;
            
            const dx = lon2 - lon1;
            const dy = lat2 - lat1;
            
            const offsetLon = -dy * 0.3;
            const offsetLat = dx * 0.3;

            const wpLon = (midLon + offsetLon).toFixed(6);
            const wpLat = (midLat + offsetLat).toFixed(6);
            const waypointStr = `${wpLon},${wpLat}`;

            // Ruta iluminada
            const urlIlu = `https://router.project-osrm.org/route/v1/driving/${origenStr};${waypointStr};${destinoStr}?geometries=geojson`;
            const respIlu = await fetch(urlIlu);
            const dataIlu = await respIlu.json();

            if (dataCorta.code === 'Ok' && dataIlu.code === 'Ok') {
                const rutaPrincipal = dataCorta.routes[0];
                const rutaAvenidas = dataIlu.routes[0];

                rutasActuales.corta = rutaPrincipal.geometry.coordinates.map(c => [c[1], c[0]]);
                rutasActuales.iluminada = rutaAvenidas.geometry.coordinates.map(c => [c[1], c[0]]);

                const minCorta = Math.ceil(rutaPrincipal.duration / 60);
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
                corta.click();
                mostrarToast(`Rutas trazadas hacia ${nombreDestino}`);

                cargarPuntosSeguros(destinoLat, destinoLng);
            }
        } catch (error) {
            console.error('Error calculando ruta OSRM:', error);
            mostrarToast('Error al conectar con el servicio de enrutamiento.');
        }
    }

    // Dibujar ruta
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

    // Buscador Nominatim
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

        // Sugerencias rápidas
        inputDestino.addEventListener('click', (e) => {
            if (e.target.value.trim().length === 0) {
                listaSugerencias.innerHTML = `
                    <li class="sugerencia-item"><span class="sugerencia-nombre">Plaza San Miguel</span><span class="sugerencia-detalle">San Miguel, Lima</span></li>
                    <li class="sugerencia-item"><span class="sugerencia-nombre">Parque de las Leyendas</span><span class="sugerencia-detalle">San Miguel, Lima</span></li>
                `;
                listaSugerencias.classList.remove('oculto');
                
                qsa('.sugerencia-item', listaSugerencias).forEach((li, idx) => {
                    li.addEventListener('click', () => {
                        const coordsMap = [[-12.0760, -77.0820], [-12.0716, -77.0863]];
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

    // Botón iniciar trayecto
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

  // === PÁGINA: reporte.html ===
  // Reporte rápido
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
    on('formReporteRapido', 'submit', async (e) => {
      e.preventDefault();
      const tipo = $('tipoIncidente'), detalles = $('detallesIncidente');
      const textoUbic = $('textoUbicacionReporte');
      await Repositorio.crearReportePreventivo({
        campus: 'san-miguel',
        tipo: tipo ? tipo.value : 'Incidente',
        ubicacion: textoUbic ? textoUbic.textContent.trim() : 'Av. La Marina · UPC San Miguel',
        detalles: detalles ? detalles.value.trim() : '',
        es_anonimo: anonimo.checked
      });
      mostrarToast(`Reporte "${tipo ? tipo.value : ''}" enviado en modo ${anonimo.checked ? 'anónimo' : 'identificado'}`);
      if (detalles) detalles.value = '';
    });
  }

  // === PÁGINA: red-confianza.html ===
  // Mi red de confianza
  async function iniciarRedConfianza() {
    const cont = $('contenedorContactos');
    if (!cont) return;
    let contactos = await Repositorio.obtenerContactos(), editandoId = null;

    const recargar = async (msg) => {
      contactos = await Repositorio.obtenerContactos();
      await actualizarInsigniaContactos();
      pintar();
      if (msg) mostrarToast(msg);
    };

    function pintar() {
      const total = $('kpiContactosTotal'), activos = $('kpiContactosActivos');
      const kpiPrimera = qs('.tarjeta-kpi-destacada .tarjeta-titulo');
      const kpiPrimeraSub = qs('.tarjeta-kpi-destacada .tarjeta-informativa-texto');
      if (total) total.textContent = contactos.length;
      if (activos) activos.textContent = contactos.filter((c) => c.status === 'Activo').length;
      const primero = contactos.find((c) => c.permission === 'Primera Respuesta') || contactos[0];
      if (kpiPrimera) kpiPrimera.textContent = primero ? primero.name : 'Sin asignar';
      if (kpiPrimeraSub) kpiPrimeraSub.textContent = primero ? 'Contacto prioritario asignado' : 'Agrega un contacto de confianza';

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

    // Clics en contactos
    cont.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      const id = b.dataset.id;
      if (b.classList.contains('btn-eliminar')) {
        await Repositorio.eliminarContacto(id);
        await recargar('Contacto eliminado de tu Red de Confianza');
      } else {
        const c = contactos.find((x) => String(x.id) === String(id));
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
    on('btnGuardarContacto', 'click', async () => {
      const nombre = ($('entradaNombreContacto').value || '').trim();
      if (!nombre) return mostrarToast('Escribe el nombre del contacto');
      cerrarModal('modalFormularioContacto');
      await Repositorio.actualizarContacto(editandoId, {
        name: nombre,
        initial: nombre[0].toUpperCase(),
        permission: $('entradaPermisoContacto').value,
        status: $('entradaEstadoContacto').value
      });
      await recargar('Contacto actualizado');
    });

    pintar();
  }

  // === PÁGINA: agregar-contacto.html ===
  // Agregar contacto
  function iniciarAgregarContacto() {
    // Bloques de código: ingresar el código de una persona de apoyo o generar el propio
    const usuarioLateral = qs('.barra-lateral .usuario-nombre');
    iniciarBloquesCodigo({
      propietario: 'estudiante',
      emisor: 'apoyo',
      nombre: () => (CTX.usuario && CTX.usuario.nombre) || (usuarioLateral && usuarioLateral.textContent.trim()) || 'Estudiante',
      alVincular: (reg, yaEnSupabase) => {
        if (!yaEnSupabase) {
          const lista = cargarContactos();
          lista.push({
            id: Date.now(), initial: (reg.nombre[0] || '?').toUpperCase(), name: `${reg.nombre} (Red de apoyo)`,
            permission: 'Alertas + Trayectos', status: 'Activo', phone: reg.tel || 'Vinculada por código'
          });
          guardarContactos(lista);
        }
        mostrarToast(`Te vinculaste con ${reg.nombre}. Ya es parte de tu red de confianza.`);
        setTimeout(() => { location.href = 'red-confianza.html'; }, 1100);
      }
    });

    const nombreIn = $('entradaNombreCompleto'), avatar = $('avatarInicialVistaPrevia');
    const nombreLbl = $('etiquetaNombreVistaPrevia'), relLbl = $('etiquetaRelacionVistaPrevia');
    const canalIn = $('entradaCanalContacto');
    if (!nombreIn || !avatar || !nombreLbl || !relLbl) return;
    const chips = qsa('.btn-relacion-chip'), radios = qsa('.opcion-radio-tarjeta');
    const chipInicial = chips.find((c) => c.classList.contains('activo'));
    let relacion = (chipInicial && chipInicial.dataset.rel) || 'Familiar';

    // Limpiar formulario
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

    on('btnEnviarInvitacion', 'click', async () => {
      const nombre = nombreIn.value.trim(), telefono = canalIn ? canalIn.value.trim() : '';
      if (!nombre || !telefono) return mostrarToast('Completa los nombres y el celular o correo');
      const radio = qs('input[name="permLevel"]:checked');
      const primera = $('interruptorPrimeraRespuesta');
      await Repositorio.agregarContacto({
        id: Date.now(),
        initial: nombre[0].toUpperCase(),
        name: `${nombre} (${relacion})`,
        relacion,
        permission: primera && primera.checked ? 'Primera Respuesta' : (radio ? radio.value : 'Alertas + Trayectos'),
        status: 'Pendiente',
        phone: telefono
      });
      mostrarToast(`Invitación enviada a ${nombre} (Estado: Pendiente)`);
      setTimeout(() => { location.href = 'red-confianza.html'; }, 1100);
    });
  }

  // === PÁGINA: estudiante/historial.html ===
  // Historial del estudiante
  async function iniciarHistorialEstudiante() {
    const tbody = $('cuerpoTablaHistorial'), buscador = $('entradaBusquedaHistorial');
    if (!tbody || !buscador) return;
    const pestanas = qsa('[data-filter]');
    const reg = (id, tipo, categoria, titulo, lugar, fecha, estado) =>
      ({ id, tipo, categoria, titulo, lugar, fecha, estado, insignia: estado.toLowerCase() });
    const reales = await Repositorio.obtenerHistorialEstudiante();
    let registros = reales !== null ? reales : [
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
            <button type="button" class="btn-secundario btn-eliminar btn-eliminar-fila" data-id="${esc(r.id)}" data-tipo="${esc(r.tipo)}">Eliminar</button>
          </td>
        </tr>`).join('')
        : '<tr><td colspan="6" style="text-align:center; padding:28px;">Aún no tienes alertas ni reportes registrados.</td></tr>';
    }

    tbody.addEventListener('click', async (e) => {
      const b = e.target.closest('.btn-eliminar-fila');
      if (!b) return;
      const id = b.dataset.id;
      const tipo = b.dataset.tipo;
      if (usarSupabase() && tipo === 'reporte') {
        await window.sb.from('reportes_preventivos').delete().eq('id', id);
      }
      registros = registros.filter((r) => String(r.id) !== String(id));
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

  // === PÁGINA: canales-ayuda.html ===
  // Canales de ayuda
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

  // === PÁGINA: estudiante/configuracion.html ===
  // Configuración y discreción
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
    const etiqueta = $('etiquetaPatronActivo');
    const patron = Almacen.leer(CLAVES.patron);
    if (etiqueta && Array.isArray(patron) && patron.length === 3) etiqueta.textContent = `Activo: ${patron.join(' · ')}`;
  }

  // === PÁGINA: patron-botones.html ===
  // Patrón de botones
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
      const punto = qs('.preajuste-titulo > span', p);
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

  // === PÁGINA: tutorial-memoria.html ===
  // Tutorial de memoria muscular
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
      if (intento.length >= 3) return;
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

  // === PÁGINA: privacidad.html ===
  // Privacidad y consentimiento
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

  // === PÁGINA: estudiante/perfil.html ===
  // Perfil del estudiante
  function iniciarPerfilEstudiante() {
    const form = $('formPerfilEstudiante');
    if (!form) return;

    const u = CTX.usuario || {};
    const datos = u.datos || {};
    const inputNombre = $('nombreEstudiante');
    const inputTel = $('telefonoEstudiante');
    const inputSede = $('sedeEstudiante');
    const avatar = qs('.perfil-avatar-circulo', form);
    const tituloNombre = qs('.perfil-nombre-titulo', form);
    const textoCodigo = qs('.perfil-codigo-texto', form);

    const pintar = () => {
      const nombre = (CTX.usuario && CTX.usuario.nombre) || 'Daniela Mendoza';
      const correo = (CTX.usuario && CTX.usuario.correo) || 'u202512345@upc.edu.pe';
      const tel = ((CTX.usuario && CTX.usuario.datos && CTX.usuario.datos.telefonoEstudiante)) || '+51 987 321 654';
      const sede = ((CTX.usuario && CTX.usuario.datos && CTX.usuario.datos.sedeEstudiante)) || 'Campus UPC San Miguel';

      if (avatar) avatar.textContent = iniciales(nombre);
      if (tituloNombre) tituloNombre.textContent = nombre;
      if (textoCodigo) textoCodigo.textContent = `${correo} · ${sede}`;
      if (inputNombre) inputNombre.value = nombre;
      if (inputTel) inputTel.value = tel;
      if (inputSede) inputSede.value = sede;
    };

    pintar();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nuevoNombre = inputNombre ? inputNombre.value.trim() : '';
      const nuevoTel = inputTel ? inputTel.value.trim() : '';
      if (!nuevoNombre) {
        if (inputNombre) inputNombre.setAttribute('aria-invalid', 'true');
        return mostrarToast('Escribe tu nombre completo.');
      }
      if (inputNombre) inputNombre.removeAttribute('aria-invalid');

      await actualizarUsuarioLocal({
        nombre: nuevoNombre,
        datos: { telefonoEstudiante: nuevoTel }
      });
      pintar();
      sincronizarMenuUsuario();
      mostrarToast('Datos de perfil actualizados correctamente');
    });

    on('btnEnviarSoporte', 'click', () => mostrarToast('Solicitud de contacto enviada a soporte.ellaalerta@upc.edu.pe'));
  }

  // === PÁGINA: entrenamiento.html ===
  // Entrenamiento inicial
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
        if (continuar) continuar.classList.remove('oculto');
        boton.disabled = true;
      }
    });
  }


  // === PÁGINA: centro-avisos.html ===
  // Red de apoyo
  const AVISOS = [
    { tipo: 'alerta', color: 'rojo', texto: 'Camila activó una alerta · Av. La Marina', hora: '22:50' },
    { tipo: 'trayecto', color: 'ambar', texto: 'Se detuvo 5 min cerca de la Puerta 2', hora: '22:44' },
    { tipo: 'trayecto', color: 'azul', texto: 'Salió de UPC San Miguel', hora: '22:41' },
    { tipo: 'trayecto', color: 'verde', texto: 'Llegó a casa · Trayecto finalizado', hora: 'Ayer 21:58' },
    { tipo: 'trayecto', color: 'azul', texto: 'Inició un trayecto compartido', hora: 'Ayer 21:20' }
  ];

  // === PÁGINAS: ninguna por ahora (RESPUESTAS_BASE no se usa en ninguna pantalla) ===
  // Respuestas base
  const RESPUESTAS_BASE = [
    { nombre: 'Mamá', estado: 'Recibió', color: 'azul' },
    { nombre: 'Diego (amigo)', estado: 'En camino', color: 'verde' },
    { nombre: 'Lucía (compañera)', estado: 'No puede', color: 'ambar' }
  ];

  // === PÁGINAS: monitoreo-en-vivo.html, centro-avisos.html, mi-cuenta.html, sala-crisis.html, configuracion.html ===
  // Perfil de apoyo base (prioriza el usuario autenticado en CTX.usuario)
  const PERFIL_APOYO_BASE = { nombre: 'Rosa Quispe', correo: 'yeison.apoyo@gmail.com', tel: '+51 987 111 222', rel: 'Mamá' };

  const perfilApoyo = () => {
    const u = CTX.usuario;
    if (u && u.rol === 'apoyo') {
      const d = u.datos || {};
      return {
        nombre: u.nombre || PERFIL_APOYO_BASE.nombre,
        correo: u.correo || PERFIL_APOYO_BASE.correo,
        tel: d.tel || PERFIL_APOYO_BASE.tel,
        rel: d.rel || PERFIL_APOYO_BASE.rel
      };
    }
    return { ...PERFIL_APOYO_BASE, ...(Almacen.leer(CLAVES.apoyoPerfil) || {}) };
  };

  // Invitaciones pendientes (demo: dos invitaciones de ejemplo hasta que se gestionen)
  const INVITACIONES_BASE = [
    { id: 1, nombre: 'María' },
    { id: 2, nombre: 'Gabriela' }
  ];
  const cargarInvitaciones = () => {
    const g = Almacen.leer(CLAVES.invitaciones);
    return Array.isArray(g) ? g : INVITACIONES_BASE.map((i) => ({ ...i }));
  };

  // === PÁGINAS: todas las de red-confianza/ con menú lateral ===
  // Insignia de invitaciones pendientes en el menú
  async function actualizarInsigniaInvitaciones() {
    const el = $('insigniaInvitacionesLateral');
    if (!el) return;
    const lista = usarSupabase() ? await Repositorio.obtenerInvitacionesApoyo() : cargarInvitaciones();
    const n = lista.length;
    el.textContent = n;
    el.hidden = n === 0;
  }

  // Sincronizar menú
  function sincronizarMenuApoyo() {
    const p = perfilApoyo();
    qsa('.barra-lateral .usuario-nombre').forEach((n) => { n.textContent = p.nombre; });
    qsa('.barra-lateral .usuario-avatar').forEach((a) => { a.textContent = iniciales(p.nombre); });
    actualizarInsigniaInvitaciones();
  }

  // === PÁGINAS: ninguna por ahora (ningún HTML tiene svg.mapa-svg) ===
  // Mapa SVG de referencia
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

  // === PÁGINA: centro-avisos.html ===
  // Fila de aviso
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
  // Pintar avisos
  function pintarAvisos(filtro) {
    const lista = $('lista-avisos'), resumen = $('avisos-resumen');
    if (lista) {
      const items = AVISOS.filter((a) => !filtro || filtro === 'todos' || a.tipo === filtro);
      lista.innerHTML = items.length ? items.map(filaAviso).join('') : '<p class="lugar-desc">Sin avisos con ese filtro.</p>';
    }
    if (resumen) resumen.innerHTML = AVISOS.slice(0, 3).map(filaAviso).join('');
  }

  // === PÁGINA: monitoreo-en-vivo.html ===
  // Monitoreo en vivo
  const ESTADO_PERSONA = {
    trayecto: { etiqueta: 'En trayecto', clase: '' },
    casa: { etiqueta: 'En casa', clase: 'finalizada' }
  };

  // Personas vinculadas
  const PERSONAS_BASE = [
    {
      id: 'daniela', nombre: 'Daniela', estado: 'trayecto', destino: 'UPC San Miguel', linea: 'Hacia UPC San Miguel',
      bateria: 82, eta: '21:45', telefono: '+51987654321',
      coords: [-12.0745, -77.0880], destinoCoords: [-12.0768, -77.0935],
      ruta: [[-12.0770, -77.0825], [-12.0760, -77.0850], [-12.0745, -77.0880], [-12.0752, -77.0912], [-12.0768, -77.0935]],
      aviso: { tipo: 'detencion', texto: 'Detención de 5 min en Av. La Marina' },
      actividad: [
        { hora: '21:27', texto: 'Detención detectada · Av. La Marina' },
        { hora: '21:18', texto: 'Daniela inició su trayecto a UPC' }
      ]
    },
    {
      id: 'janet', nombre: 'Janet', estado: 'casa', destino: 'Casa', linea: 'Llegada confirmada',
      bateria: 64, eta: null, telefono: '+51987123456',
      coords: [-12.0560, -77.0630], destinoCoords: null, ruta: null,
      aviso: { tipo: 'llegada', texto: 'Llegada confirmada a casa · 21:05' },
      actividad: [
        { hora: '21:05', texto: 'Janet llegó a casa · Trayecto finalizado' },
        { hora: '20:32', texto: 'Janet inició su trayecto a casa' }
      ]
    },
    {
      id: 'yasmira', nombre: 'Yasmira', estado: 'casa', destino: 'Casa', linea: 'Llegada confirmada',
      bateria: 91, eta: null, telefono: '+51987333444',
      coords: [-12.1190, -77.0300], destinoCoords: null, ruta: null,
      aviso: { tipo: 'llegada', texto: 'Llegada confirmada a casa · 20:48' },
      actividad: [
        { hora: '20:48', texto: 'Yasmira llegó a casa · Trayecto finalizado' },
        { hora: '20:15', texto: 'Yasmira inició su trayecto a casa' }
      ]
    }
  ];

  // Persona desde un vínculo aceptado
  function personaDesdeVinculo(v) {
    const nombre = v.apodo || v.nombre;
    const f = v.vinculada ? new Date(v.vinculada) : null;
    const hora = f && !isNaN(f) ? f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }) : '--:--';
    return {
      id: `v${v.id}`, nombre, estado: 'casa', destino: 'Casa', linea: 'Sin trayectos activos',
      bateria: null, eta: null, telefono: null, coords: null, destinoCoords: null, ruta: null,
      aviso: { tipo: 'info', texto: `Vinculada recientemente${v.parentesco ? ` · ${v.parentesco}` : ''}` },
      actividad: [{ hora, texto: `Te vinculaste con ${nombre}` }]
    };
  }
  function cargarPersonasVinculadas() {
    const personas = PERSONAS_BASE.map((p) => ({ ...p }));
    const vinculos = Almacen.leer(CLAVES.vinculos);
    if (Array.isArray(vinculos)) {
      vinculos.forEach((v) => {
        const nombre = String(v.apodo || v.nombre || '').toLowerCase();
        if (nombre && !personas.some((p) => p.nombre.toLowerCase() === nombre)) personas.push(personaDesdeVinculo(v));
      });
    }
    return personas;
  }

  async function iniciarMonitoreoEnVivo() {
    const lista = $('listaPersonasVinculadas');
    if (!lista) return;
    const ui = {
      resumen: $('resumenRedVinculada'), nombre: $('detalleNombre'), destino: $('detalleDestino'),
      bateria: $('detalleBateria'), eta: $('detalleEta'), aviso: $('detalleAviso'),
      avisoIcono: $('detalleAvisoIcono'), avisoTexto: $('detalleAvisoTexto'),
      actividad: $('detalleActividad'), llamar: $('btnLlamarPersona'), textoLlamar: $('textoLlamarPersona')
    };
    const personas = await Repositorio.obtenerPersonasVinculadasApoyo();
    const VISTA_LIMA = { coords: [-12.0800, -77.0300], zoom: 12 };
    const svg = (interior) => `<svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${interior}</svg>`;
    const ICONO_USUARIO = svg('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>');
    const ICONO_FLECHA = '<svg class="icono persona-flecha" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';
    const ICONOS_AVISO = {
      detencion: svg('<polygon points="12 2 22 12 12 22 2 12 12 2"></polygon><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>'),
      llegada: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>'),
      info: svg('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle>')
    };
    const CLASE_AVISO_PERSONA = { detencion: '', llegada: ' exito', info: ' info' };
    let activa = (personas.find((p) => p.estado === 'trayecto') || personas[0] || {}).id || null;

    // Mapa Leaflet - Monitoreo
    const mapa = crearMapa('mapa-monitoreo-vivo', VISTA_LIMA.coords, VISTA_LIMA.zoom);
    const capa = mapa ? L.layerGroup().addTo(mapa) : null;
    const colorRuta = getComputedStyle(document.documentElement).getPropertyValue('--color-primario').trim() || '#2E3F6D';
    const crearIconoPersona = (clase) => L.divIcon({
      className: `marcador-crisis ${clase}`, html: ICONO_USUARIO, iconSize: [30, 30], iconAnchor: [15, 15]
    });

    // Lista de personas
    function pintarLista() {
      const enTrayecto = personas.filter((p) => p.estado === 'trayecto').length;
      ui.resumen.textContent = `${personas.length} ${personas.length === 1 ? 'vinculada' : 'vinculadas'} · ${enTrayecto} en trayecto`;
      lista.innerHTML = personas.length ? personas.map((p) => {
        const e = ESTADO_PERSONA[p.estado];
        const sel = p.id === activa;
        return `
          <button type="button" class="persona-tarjeta${sel ? ' seleccionada' : ''}" data-id="${esc(p.id)}" aria-pressed="${sel}">
            <span class="persona-fila-superior">
              <span class="persona-nombre-grupo">${ICONO_USUARIO}<span class="persona-nombre">${esc(p.nombre)}</span></span>
              ${ICONO_FLECHA}
            </span>
            <span class="estado-etiqueta ${e.clase}">${esc(e.etiqueta)}</span>
            <span class="persona-linea">${esc(p.linea)}</span>
          </button>`;
      }).join('') : '<p class="lugar-desc">Aún no tienes personas vinculadas. Acepta una invitación para comenzar.</p>';
    }

    // Trazado en el mapa
    function dibujarMapa(p) {
      if (!mapa || !capa) return;
      capa.clearLayers();
      const puntos = [];
      if (p.ruta && p.ruta.length > 1) {
        L.polyline(p.ruta, { color: colorRuta, weight: 5, opacity: 0.85 }).addTo(capa);
        puntos.push(...p.ruta);
      }
      if (p.destinoCoords) {
        L.marker(p.destinoCoords, { icon: crearIconoPersona('marcador-destino') })
          .bindPopup(`<b>Destino</b><br>${esc(p.destino)}`).addTo(capa);
      }
      if (p.coords) {
        L.marker(p.coords, { icon: crearIconoPersona('marcador-unidad') })
          .bindPopup(`<b>${esc(p.nombre)}</b><br>${esc(ESTADO_PERSONA[p.estado].etiqueta)}`).addTo(capa);
        if (!puntos.length) puntos.push(p.coords);
      }
      if (puntos.length > 1) mapa.fitBounds(puntos, { padding: [30, 30], maxZoom: 16 });
      else if (puntos.length === 1) mapa.setView(puntos[0], 15);
      else mapa.setView(VISTA_LIMA.coords, VISTA_LIMA.zoom);
      refrescarMapa(mapa);
    }

    // Panel de detalle
    function pintarDetalle() {
      const p = personas.find((x) => x.id === activa);
      if (!p) return;
      const e = ESTADO_PERSONA[p.estado];
      ui.nombre.textContent = `${p.nombre} · ${e.etiqueta}`;
      ui.destino.textContent = `${p.estado === 'trayecto' ? 'Destino' : 'Ubicación'} · ${p.destino}`;
      ui.bateria.textContent = p.bateria == null ? 'Sin datos de batería' : `${p.bateria}% de batería`;
      ui.eta.textContent = p.eta || '—';
      ui.aviso.className = `detalle-aviso${CLASE_AVISO_PERSONA[p.aviso.tipo] || ''}`;
      ui.avisoIcono.innerHTML = ICONOS_AVISO[p.aviso.tipo] || ICONOS_AVISO.info;
      ui.avisoTexto.textContent = p.aviso.texto;
      ui.actividad.innerHTML = p.actividad.map((a) =>
        `<li class="actividad-item"><span class="actividad-hora">${esc(a.hora)}</span><span>${esc(a.texto)}</span></li>`).join('');
      ui.textoLlamar.textContent = `Llamar a ${p.nombre}`;
      if (p.telefono) {
        ui.llamar.setAttribute('href', `tel:${p.telefono}`);
        ui.llamar.removeAttribute('aria-disabled');
      } else {
        ui.llamar.setAttribute('href', '#');
        ui.llamar.setAttribute('aria-disabled', 'true');
      }
      dibujarMapa(p);
    }

    // Seleccionar persona
    function seleccionar(id) {
      activa = id;
      qsa('.persona-tarjeta', lista).forEach((b) => {
        const sel = b.dataset.id === id;
        b.classList.toggle('seleccionada', sel);
        b.setAttribute('aria-pressed', String(sel));
      });
      pintarDetalle();
    }

    on(lista, 'click', (e) => {
      const b = e.target.closest('.persona-tarjeta');
      if (b) seleccionar(b.dataset.id);
    });
    on(ui.llamar, 'click', (e) => {
      if (ui.llamar.getAttribute('aria-disabled') === 'true') return e.preventDefault();
      const p = personas.find((x) => x.id === activa);
      if (p) mostrarToast(`Abriendo el marcador: ${p.nombre}`);
    });
    window.addEventListener('resize', () => refrescarMapa(mapa));

    pintarLista();
    pintarDetalle();
  }

  // === PÁGINA: centro-avisos.html ===
  // Centro de avisos
  async function iniciarCentroAvisos() {
    const pestanas = qsa('#pestanasAvisos [data-pestana]');
    const paneles = { casos: $('panel-casos'), historial: $('panel-historial') };
    let radar = null;

    // Pestañas
    function mostrarPestana(nombre) {
      const activo = pestanas.find((b) => b.dataset.pestana === nombre) || pestanas[0];
      if (!activo) return;
      pestanas.forEach((b) => {
        const es = b === activo;
        b.classList.toggle('btn-primario', es);
        b.classList.toggle('btn-secundario', !es);
        b.setAttribute('aria-selected', String(es));
      });
      Object.keys(paneles).forEach((k) => { if (paneles[k]) paneles[k].classList.toggle('oculto', k !== activo.dataset.pestana); });
      if (activo.dataset.pestana === 'casos') refrescarMapa(radar);
    }
    const pestanaDesdeHash = () => (location.hash === '#historial' ? 'historial' : 'casos');

    const casosSupabase = await Repositorio.obtenerCasosActivosApoyo();
    const avisosSupabase = await Repositorio.obtenerAvisosApoyo();

    // Radar de casos activos
    function iniciarRadarCasos() {
      const contenedorMapa = $('mapa-centro-avisos');
      const contenedorLista = $('lista-casos-monitoreo');
      const filtroSelect = $('filtroCasos');
      const btnCentrar = $('btnCentrarRadar');
      const panelResumen = $('resumenCasoSeleccionado');
      if (!contenedorMapa || !contenedorLista) return null;

      const marcadoresMapa = {};
      const tarjetasDOM = {};
      const vistaLimaGeneral = { coords: [-12.0800, -77.0300], zoom: 12 };

      // Casos activos (desde Supabase cuando está activo, o demo local)
      const casosActivos = casosSupabase !== null ? casosSupabase : [
        { id: 'caso-1', nombre: 'Camila R.', distrito: 'San Miguel', ubicacion: 'Av. La Marina cdra. 28', coords: [-12.0768, -77.0935], estado: 'peligro', etiqueta: 'SOS Inminente', bateria: '68%', hora: '22:50' },
        { id: 'caso-2', nombre: 'Sofía T.', distrito: 'Surco', ubicacion: 'Av. Encalada cdra. 12', coords: [-12.1150, -76.9720], estado: 'movimiento', etiqueta: 'Trayecto Activo', bateria: '82%', hora: '22:45' },
        { id: 'caso-3', nombre: 'Luciana M.', distrito: 'Miraflores', ubicacion: 'Parque Kennedy', coords: [-12.1215, -77.0298], estado: 'peligro', etiqueta: 'Desvío de Ruta', bateria: '15%', hora: '22:55' },
        { id: 'caso-4', nombre: 'Valeria Q.', distrito: 'Los Olivos', ubicacion: 'Av. Carlos Izaguirre', coords: [-11.9950, -77.0700], estado: 'movimiento', etiqueta: 'Llegando a destino', bateria: '40%', hora: '22:30' }
      ];

      // Mapa vista general
      const mapa = crearMapa('mapa-centro-avisos', vistaLimaGeneral.coords, vistaLimaGeneral.zoom);

      // Iconos de marcador
      const svgSOS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
      const svgTrayecto = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>';
      const crearIconoMonitoreo = (estado) => {
        const esSOS = estado === 'peligro';
        return L.divIcon({
          className: `marcador-crisis ${esSOS ? 'marcador-alerta-viva pulso-activo' : 'marcador-unidad'}`,
          html: esSOS ? svgSOS : svgTrayecto,
          iconSize: esSOS ? [36, 36] : [28, 28],
          iconAnchor: esSOS ? [18, 18] : [14, 14]
        });
      };
      const pintarResumenGeneral = (n) => {
        panelResumen.innerHTML = `<strong>Vista General:</strong> Mostrando <span id="contadorCasosVisibles">${n}</span> casos activos. Selecciona un caso de la lista para ver sus detalles.`;
      };

      // Renderizar casos
      function renderizarCasos(filtro = 'todas') {
        contenedorLista.innerHTML = '';
        if (mapa) Object.values(marcadoresMapa).forEach((m) => mapa.removeLayer(m));
        Object.keys(marcadoresMapa).forEach((k) => delete marcadoresMapa[k]);
        Object.keys(tarjetasDOM).forEach((k) => delete tarjetasDOM[k]);
        let casosMostrados = 0;

        casosActivos.forEach((caso) => {
          if (filtro !== 'todas' && caso.estado !== filtro) return;
          casosMostrados++;

          // Tarjeta del caso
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
            <div class="caso-detalle">Hora: ${esc(caso.hora)} · Batería: ${esc(caso.bateria)}</div>`;
          contenedorLista.appendChild(tarjeta);
          tarjetasDOM[caso.id] = tarjeta;

          // Enfocar caso
          const enfocarCaso = () => {
            Object.values(tarjetasDOM).forEach((t) => t.classList.remove('seleccionado'));
            tarjeta.classList.add('seleccionado');
            if (mapa) mapa.flyTo(caso.coords, 16, { duration: 1.5 });
            if (marcadoresMapa[caso.id]) marcadoresMapa[caso.id].openPopup();
            panelResumen.innerHTML = `<strong>Rastreo activo:</strong> ${esc(caso.nombre)} · ${esc(caso.ubicacion)} (${esc(caso.etiqueta)})`;
          };
          tarjeta.addEventListener('click', enfocarCaso);

          // Marcador del caso
          if (mapa) {
            const marcador = L.marker(caso.coords, { icon: crearIconoMonitoreo(caso.estado) })
              .bindPopup(`<b>${esc(caso.nombre)}</b><br>Estado: ${esc(caso.etiqueta)}<br>Ubicación: ${esc(caso.ubicacion)}`);
            marcador.addTo(mapa);
            marcadoresMapa[caso.id] = marcador;
            marcador.on('click', () => {
              enfocarCaso();
              tarjeta.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
          }
        });

        const contador = $('contadorCasosVisibles');
        if (contador) contador.textContent = casosMostrados;
        if (casosMostrados === 0) contenedorLista.innerHTML = '<p class="lugar-desc">No hay casos que coincidan con el filtro.</p>';
        return casosMostrados;
      }

      // Centrar radar
      function centrarRadar(n) {
        Object.values(tarjetasDOM).forEach((t) => t.classList.remove('seleccionado'));
        if (mapa) {
          mapa.closePopup();
          mapa.flyTo(vistaLimaGeneral.coords, vistaLimaGeneral.zoom, { duration: 1.5 });
        }
        pintarResumenGeneral(n);
      }

      renderizarCasos();
      refrescarMapa(mapa);
      if (filtroSelect) filtroSelect.addEventListener('change', (e) => centrarRadar(renderizarCasos(e.target.value)));
      if (btnCentrar) btnCentrar.addEventListener('click', () => centrarRadar(Object.keys(tarjetasDOM).length));
      window.addEventListener('resize', () => refrescarMapa(mapa));
      return mapa;
    }

    // Historial de avisos
    function iniciarHistorial() {
      const listaEl = $('lista-avisos');
      if (!listaEl) return;
      const pintarListaAvisos = (filtro) => {
        const items = avisosSupabase.filter((a) => !filtro || filtro === 'todos' || a.tipo === filtro);
        listaEl.innerHTML = items.length ? items.map(filaAviso).join('') : '<p class="lugar-desc">No tienes avisos registrados todavía.</p>';
      };
      pintarListaAvisos('todos');
      const botones = qsa('#filtros-avisos [data-f]');
      botones.forEach((b) => b.addEventListener('click', () => {
        marcarFiltroActivo(botones, b);
        pintarListaAvisos(b.dataset.f);
      }));
    }

    radar = iniciarRadarCasos();
    iniciarHistorial();
    pestanas.forEach((b) => b.addEventListener('click', () => {
      mostrarPestana(b.dataset.pestana);
      history.replaceState(null, '', b.dataset.pestana === 'historial' ? '#historial' : `${location.pathname}${location.search}`);
    }));
    window.addEventListener('hashchange', () => mostrarPestana(pestanaDesdeHash()));
    mostrarPestana(pestanaDesdeHash());
  }

  // === PÁGINA: sala-crisis.html ===
  // Sala de crisis
  async function iniciarSalaCrisis() {
    const listaResp = $('lista-resp');
    const botones = qsa('.acciones-respuesta .btn-primario, .acciones-respuesta .btn-secundario');
    const llamadores = qsa('.btn-llamada');
    const aviso = $('aviso-aut');
    let mapaCrisis = null;
    let trazoRespuesta = null;

    const crisisData = await Repositorio.obtenerAlertaActivaCrisis();

    const pildoraCont = $('pildoraEstadoCrisis') || qs('.encabezado-estado-pildora');
    const pildoraTexto = pildoraCont ? qs('span', pildoraCont) : null;
    const cajaEmergencia = $('cajaAlertaCrisis') || qs('.caja-emergencia');
    const resumenPolicia = $('resumenPoliciaCrisis') || qs('.aviso-invitacion-caja');

    // Si estamos conectados a Supabase y no hay ninguna alerta SOS activa para este usuario de apoyo:
    if (crisisData === null) {
      if (pildoraCont) pildoraCont.classList.remove('estado-alerta');
      if (pildoraTexto) pildoraTexto.textContent = 'SIN ALERTAS ACTIVAS';
      if (cajaEmergencia) {
        cajaEmergencia.classList.remove('caja-emergencia');
        cajaEmergencia.innerHTML = `
          <span class="estado-etiqueta finalizada">Todo en orden</span>
          <h3 class="tarjeta-titulo emergencia-titulo" style="color: var(--color-titulo);">No hay alertas SOS activas en tu red</h3>
          <p class="tarjeta-subtitulo emergencia-detalle" style="color: var(--color-texto-secundario);">Cuando alguna persona vinculada active una alerta SOS, aparecerá aquí en tiempo real.</p>
        `;
      }
      if (resumenPolicia) resumenPolicia.hidden = true;
      botones.forEach((b) => { b.disabled = true; });
      if (listaResp) {
        listaResp.innerHTML = '<p class="lugar-desc">Sin respuestas pendientes porque no hay emergencias activas.</p>';
      }
      if ($('mapa-sala-crisis')) {
        mapaCrisis = crearMapa('mapa-sala-crisis', [-12.0768, -77.0935], 15);
        setTimeout(() => refrescarMapa(mapaCrisis), 400);
      }
      return;
    }

    // Datos de emergencia (real desde Supabase o demo local)
    const emergencia = crisisData !== 'demo' ? crisisData.alerta : {
        victima: "Camila R.",
        lat: -12.0768,
        lng: -77.0935,
        tipo: "Acoso",
        direccion: "Av. La Marina cdra. 28, cerca de la Puerta 2",
        hora: "22:50",
        bateria: "68%"
    };

    if (pildoraCont) pildoraCont.classList.add('estado-alerta');
    if (pildoraTexto) pildoraTexto.textContent = `ALERTA ACTIVA · ${emergencia.hora}`;
    if (cajaEmergencia) {
      cajaEmergencia.classList.add('caja-emergencia');
      cajaEmergencia.innerHTML = `
        <span class="estado-etiqueta inminente">Peligro inminente</span>
        <h3 class="tarjeta-titulo emergencia-titulo">${esc(emergencia.victima)} pidió ayuda</h3>
        <p class="tarjeta-subtitulo emergencia-detalle">${esc(emergencia.tipo)} · ${esc(emergencia.direccion)}</p>
        <p class="tarjeta-subtitulo emergencia-coordenadas">Coordenadas: ${esc(emergencia.lat)}, ${esc(emergencia.lng)} · Batería ${esc(emergencia.bateria)}</p>
      `;
    }
    if (resumenPolicia) {
      resumenPolicia.hidden = false;
      const txtPol = $('textoResumenPoliciaCrisis');
      if (txtPol) {
        txtPol.textContent = `Estudiante (${emergencia.victima}) en peligro por ${emergencia.tipo.toLowerCase()}. Ubicación: ${emergencia.direccion}. Hora: ${emergencia.hora}.`;
      }
    }

    const unidadesApoyo = [
        { id: "Unidad Serenazgo 1", lat: -12.0740, lng: -77.0910, estado: "Disponible" },
        { id: "Caseta Seguridad UPC", lat: -12.0760, lng: -77.0920, estado: "Fija" }
    ];

    // Mapa Leaflet - Crisis
    if ($('mapa-sala-crisis')) {
        mapaCrisis = crearMapa('mapa-sala-crisis', [emergencia.lat, emergencia.lng], 16);

        const crearIcono = (clase, svg) => L.divIcon({ 
            className: `marcador-crisis ${clase}`, html: svg, iconSize: [36, 36], iconAnchor: [18, 18] 
        });

        // Icono de víctima
        const svgVictima = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
        L.marker([emergencia.lat, emergencia.lng], { 
            icon: crearIcono('marcador-alerta-viva pulso-activo', svgVictima) 
        }).addTo(mapaCrisis).bindPopup(`
            <b>ALERTA: ${emergencia.victima}</b><br>
            Tipo: ${emergencia.tipo}<br>
            Hora: ${emergencia.hora}<br>
            Batería: ${emergencia.bateria}
        `).openPopup();

        // Iconos de unidades
        const svgUnidad = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`;
        unidadesApoyo.forEach(u => {
            L.marker([u.lat, u.lng], { 
                icon: crearIcono('marcador-unidad', svgUnidad) 
            }).addTo(mapaCrisis).bindPopup(`<b>${u.id}</b><br>Estado: ${u.estado}`);
        });

        setTimeout(() => refrescarMapa(mapaCrisis), 400);
    }

    // Respuestas de contactos
    if (listaResp) {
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

      renderizarLista();

      // Botones de respuesta
      botones.forEach(b => {
        b.addEventListener('click', () => {
          if (b.disabled) return;
          const resp = b.dataset.resp;
          
          if (resp === 'camino') {
             mostrarToast('Confirmaste que vas en camino');
             yoConfirmado = true;
             renderizarLista();
             
             botones.forEach(bx => bx.disabled = true);
             b.textContent = 'Confirmado';
             b.classList.add('seleccionada');

             // Línea hacia víctima
             if (mapaCrisis) {
                 const miUbicacion = [-12.0780, -77.0890];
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

    // Llamadas a autoridades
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


  
  // === PÁGINA: mi-cuenta.html ===
  // Mi cuenta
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

    on('guardar-perfil', 'click', async () => {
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
      await actualizarUsuarioLocal({
        nombre: nuevo.nombre,
        correo: nuevo.correo,
        datos: { tel: nuevo.tel, rel: nuevo.rel }
      });
      mostrarPerfil();
      sincronizarMenuUsuario();
      mostrarToast('Cambios guardados.');
    });
    on('cambiar-clave', 'click', () => mostrarToast('Te enviamos un enlace a ' + perfilApoyo().correo));
  }

  // === PÁGINA: red-confianza/configuracion.html ===
  // Configuración de apoyo
  const APOYO_PREFS_BASE = { criticas: true, segundoPlano: true, avisosTrayecto: true, avisosDesvio: true, sonido: true, vibracion: true, canal: 'app' };
  function iniciarConfiguracionApoyo() {
    const interruptores = [
      ['interruptorCriticas', 'criticas', 'Notificaciones críticas'],
      ['interruptorSegundoPlano', 'segundoPlano', 'Alertas en segundo plano'],
      ['interruptorAvisosTrayecto', 'avisosTrayecto', 'Avisos de trayecto'],
      ['interruptorAvisosDesvio', 'avisosDesvio', 'Avisos de detención o desvío'],
      ['interruptorSonidoApoyo', 'sonido', 'Sonido de alerta'],
      ['interruptorVibracionApoyo', 'vibracion', 'Vibración']
    ];
    if (!interruptores.some(([id]) => $(id))) return;
    const leerPrefs = () => ({ ...APOYO_PREFS_BASE, ...(Almacen.leer(CLAVES.apoyoPrefs) || {}) });
    const prefs = leerPrefs();

    // Interruptores
    interruptores.forEach(([id, clave, nombre]) => {
      const el = $(id);
      if (!el) return;
      el.checked = prefs[clave];
      el.addEventListener('change', () => {
        Almacen.guardar(CLAVES.apoyoPrefs, { ...leerPrefs(), [clave]: el.checked });
        mostrarToast(`${nombre}: ${el.checked ? 'activado' : 'desactivado'}`);
      });
    });

    // Canal preferido
    const canal = $('selectCanalAlertas');
    if (canal) {
      canal.value = prefs.canal;
      canal.addEventListener('change', () => {
        Almacen.guardar(CLAVES.apoyoPrefs, { ...leerPrefs(), canal: canal.value });
        mostrarToast(`Canal de alertas críticas: ${canal.options[canal.selectedIndex].text}`);
      });
    }
  }

  // === PÁGINA: gestion-invitaciones.html ===
  // Gestión de invitaciones y vinculación
  async function iniciarGestionInvitaciones() {
    const lista = $('listaInvitaciones');
    if (!lista) return;
    const ui = {
      resumen: $('resumenInvitaciones'), titulo: $('detalleTitulo'), subtitulo: $('detalleSubtitulo'),
      criticas: $('permisoCriticas'), segundoPlano: $('permisoSegundoPlano'),
      apodo: $('entradaApodo'), parentesco: $('selectorParentesco'),
      guardar: $('btnGuardarVinculo'), rechazar: $('btnRechazarInvitacion')
    };
    const ICONO_USUARIO = '<svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
    const ICONO_FLECHA = '<svg class="icono invitacion-flecha" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';

    let invitaciones = await Repositorio.obtenerInvitacionesApoyo();
    let activa = invitaciones.length ? invitaciones[0].id : null;

    const guardarInvitaciones = async () => {
      if (!usarSupabase()) {
        Almacen.guardar(CLAVES.invitaciones, invitaciones);
      }
      await actualizarInsigniaInvitaciones();
    };

    // Lista de invitaciones (seleccionable)
    function pintarLista() {
      const n = invitaciones.length;
      ui.resumen.textContent = n === 0 ? 'No tienes invitaciones pendientes'
        : n === 1 ? '1 persona quiere conectar contigo' : `${n} personas quieren conectar contigo`;
      lista.innerHTML = n ? invitaciones.map((inv) => {
        const sel = inv.id === activa;
        return `
          <button type="button" class="invitacion-opcion${sel ? ' seleccionada' : ''}" data-id="${esc(inv.id)}" aria-pressed="${sel}">
            ${ICONO_USUARIO}
            <span class="invitacion-datos">
              <span class="lugar-titulo">${esc(inv.nombre)}</span>
              <span class="lugar-desc">Pendiente${sel ? ' · Seleccionada' : ''}</span>
            </span>
            ${ICONO_FLECHA}
          </button>`;
      }).join('') : '<p class="lugar-desc">Cuando alguien te invite, aparecerá aquí. También puedes ingresar un código.</p>';
    }

    // Detalle de la invitación elegida
    function pintarDetalle() {
      const inv = invitaciones.find((i) => i.id === activa);
      [ui.criticas, ui.segundoPlano, ui.apodo, ui.parentesco, ui.guardar, ui.rechazar].forEach((c) => { c.disabled = !inv; });
      ui.apodo.removeAttribute('aria-invalid');
      ui.criticas.checked = true;
      ui.segundoPlano.checked = true;
      if (!inv) {
        ui.titulo.textContent = 'Selecciona una invitación';
        ui.subtitulo.textContent = 'Elige una invitación de la lista para revisar los permisos y vincularte.';
        ui.apodo.value = '';
        return;
      }
      ui.titulo.textContent = `${inv.nombre} te invita a su red`;
      ui.subtitulo.textContent = 'Como contacto de confianza recibirás alertas y podrás acompañar sus trayectos.';
      ui.apodo.value = inv.nombre;
      ui.parentesco.selectedIndex = 0;
    }

    function seleccionar(id) {
      activa = id;
      pintarLista();
      pintarDetalle();
    }
    // Quitar la invitación atendida y pasar a la siguiente
    function resolver(inv) {
      invitaciones = invitaciones.filter((i) => i.id !== inv.id);
      guardarInvitaciones();
      seleccionar(invitaciones.length ? invitaciones[0].id : null);
    }

    on(lista, 'click', (e) => {
      const b = e.target.closest('.invitacion-opcion');
      if (b) seleccionar(b.dataset.id);
    });

    on(ui.guardar, 'click', async () => {
      const inv = invitaciones.find((i) => String(i.id) === String(activa));
      if (!inv) return mostrarToast('Selecciona una invitación primero.');
      const apodo = ui.apodo.value.trim();
      ui.apodo.setAttribute('aria-invalid', String(!apodo));
      if (!apodo) return mostrarToast('Escribe el apodo con el que verás a esta persona.');
      if (usarSupabase()) {
        await window.sb.from('contactos_confianza').update({
          apodo_estudiante: apodo,
          relacion: ui.parentesco.value,
          notificaciones_criticas: ui.criticas.checked,
          alertas_segundo_plano: ui.segundoPlano.checked,
          estado: 'Activo'
        }).eq('id', inv.id);
      } else {
        const vinculos = Almacen.leer(CLAVES.vinculos);
        Almacen.guardar(CLAVES.vinculos, (Array.isArray(vinculos) ? vinculos : []).concat([{
          id: inv.id, nombre: inv.nombre, apodo, parentesco: ui.parentesco.value,
          notificacionesCriticas: ui.criticas.checked, alertasSegundoPlano: ui.segundoPlano.checked,
          vinculada: new Date().toISOString()
        }]));
      }
      mostrarToast(`Te vinculaste con ${inv.nombre}. Ahora recibirás sus alertas.`);
      await resolver(inv);
    });

    on(ui.rechazar, 'click', async () => {
      const inv = invitaciones.find((i) => String(i.id) === String(activa));
      if (!inv) return;
      if (usarSupabase()) {
        await window.sb.from('contactos_confianza').update({ estado: 'Rechazado' }).eq('id', inv.id);
      }
      mostrarToast(`Rechazaste la invitación de ${inv.nombre}.`);
      await resolver(inv);
    });
    on(ui.apodo, 'input', () => ui.apodo.removeAttribute('aria-invalid'));

    // Bloques de código: ingresar el código de una estudiante o generar el propio
    iniciarBloquesCodigo({
      propietario: 'apoyo',
      emisor: 'estudiante',
      nombre: () => perfilApoyo().nombre,
      tel: () => perfilApoyo().tel,
      alVincular: async (reg, yaEnSupabase) => {
        if (yaEnSupabase) {
          mostrarToast(`Te vinculaste con ${reg.nombre}. Ya puedes ver sus trayectos en Monitoreo en Vivo.`);
          await actualizarInsigniaInvitaciones();
          return;
        }
        const nueva = { id: Date.now(), nombre: reg.nombre };
        invitaciones = [nueva].concat(invitaciones);
        await guardarInvitaciones();
        seleccionar(nueva.id);
        mostrarToast(`Código válido: ${reg.nombre} te invita a su red.`);
      }
    });

    pintarLista();
    pintarDetalle();
  }


  // Segmento seguridad

  // Datos base de alertas por campus (demo; en producción se consultan en Supabase)
  const ALERTAS_CAMPUS_BASE = {
    'san-miguel': [
      { id: '1', tipo: 'Acoso', direccion: 'Avenida La Marina', hora: '22:50', coords: '-12.073614, -77.101125', estado: 'pendiente' },
      { id: '2', tipo: 'Seguimiento', direccion: 'Avenida Escardó', hora: '22:35', coords: '-12.071408024012014, -77.09182955050444', estado: 'pendiente' },
      { id: '3', tipo: 'Poca iluminación', direccion: 'Avenida Precursores', hora: '21:40', coords: '-12.069840713638767, -77.09593976804254', estado: 'atendida' },
      { id: '4', tipo: 'Robo de pertenencias', direccion: 'Avenida Venezuela', hora: '23:40', coords: '-12.06096614419872, -77.08344627803707', estado: 'pendiente' }
    ],
    'san-isidro': [
      { id: 'si-1', tipo: 'Seguimiento', direccion: 'Av. General Salaverry cdra. 22', hora: '22:15', coords: '-12.0872, -77.0501', estado: 'pendiente' },
      { id: 'si-2', tipo: 'Poca iluminación', direccion: 'Calle Los Castaños', hora: '21:10', coords: '-12.0885, -77.0489', estado: 'atendida' }
    ],
    'monterico': [
      { id: 'mo-1', tipo: 'Acoso', direccion: 'Av. Primavera cdra. 23', hora: '22:40', coords: '-12.1041, -76.9629', estado: 'pendiente' },
      { id: 'mo-2', tipo: 'Robo de pertenencias', direccion: 'Puerta Vehicular Alonso de Molina', hora: '21:55', coords: '-12.1028, -76.9645', estado: 'pendiente' }
    ],
    'villa': [
      { id: 'vi-1', tipo: 'Paradero solitario', direccion: 'Av. Alameda San Marcos', hora: '22:20', coords: '-12.1973, -77.0085', estado: 'pendiente' },
      { id: 'vi-2', tipo: 'Poca iluminación', direccion: 'Av. Huaylas · Paradero', hora: '20:50', coords: '-12.1958, -77.0102', estado: 'atendida' }
    ]
  };

  // === PÁGINA: bandeja-alerta.html ===
  // Bandeja de alertas
  async function iniciarBandejaAlertas() {
    const ui = {
      etiqueta: $('detalle-etiqueta'), titulo: $('detalle-titulo'), direccion: $('detalle-direccion'),
      tiempo: $('detalle-tiempo'), coordenadas: $('detalle-coordenadas'), atender: $('btn-marcar-atendida'),
      coordinar: $('btn-coordinar-policia')
    };
    const contenedorLista = $('contenedorListaAlertas');
    if (!ui.etiqueta || !ui.titulo || !contenedorLista) return;

    const selectCampus = $('campus');
    const inputBuscador = $('buscadorAlertas');
    const botonesFiltro = qsa('#filtrosAlertas button');
    const contador = $('contadorAlertas');

    let campusActual = (selectCampus && selectCampus.value) || 'san-miguel';
    let alertasLista = [];
    let activaId = null;
    let mapa = null;
    let marcador = null;
    let filtroActual = 'todas';

    const normalizar = (str) => String(str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    function estiloEtiqueta(atendida) {
      ui.etiqueta.className = atendida ? 'ruta-insignia-segura' : 'ruta-insignia-peligro';
      ui.etiqueta.style.backgroundColor = '';
      ui.etiqueta.style.color = '';
    }

    function limpiarDetalle() {
      activaId = null;
      ui.etiqueta.className = 'estado-etiqueta';
      ui.etiqueta.textContent = 'SELECCIONE UNA ALERTA';
      ui.titulo.textContent = 'Esperando selección...';
      ui.direccion.textContent = 'Ubicación no seleccionada...';
      if (ui.tiempo) ui.tiempo.textContent = 'Hora: --:--';
      if (ui.coordenadas) ui.coordenadas.textContent = 'Coordenadas: ----.----, ----.----';
      if (ui.atender) ui.atender.style.display = '';
    }

    function mostrarDetalle(a) {
      if (!a) return limpiarDetalle();
      activaId = String(a.id);
      const yaAtendida = a.estado === 'atendida';
      ui.etiqueta.textContent = yaAtendida ? 'ATENDIDA FINALIZADA' : 'PENDIENTE ACTIVA';
      estiloEtiqueta(yaAtendida);
      ui.titulo.textContent = `Tipo: ${a.tipo}`;
      ui.direccion.textContent = `Dirección: ${a.direccion}`;
      if (ui.tiempo) ui.tiempo.textContent = `Hora: ${a.hora}`;
      if (ui.coordenadas) ui.coordenadas.textContent = `Coordenadas: ${a.coords}`;
      if (ui.atender) ui.atender.style.display = yaAtendida ? 'none' : '';
      elegir(qsa('.ruta-opcion-tarjeta', contenedorLista), 'seleccionada', $(`tarjeta-${a.id}`));

      const [lat, lng] = a.coords.split(',').map(parseFloat);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (!mapa) {
        mapa = crearMapa('map', [lat, lng], 17);
        if (mapa) marcador = L.marker([lat, lng]).addTo(mapa);
      } else {
        mapa.setView([lat, lng], 17);
        if (marcador) marcador.setLatLng([lat, lng]);
      }
      refrescarMapa(mapa);
    }

    function renderizarLista() {
      const query = inputBuscador ? normalizar(inputBuscador.value) : '';
      const filtradas = alertasLista.filter((a) => {
        const esAtendida = a.estado === 'atendida';
        if (filtroActual === 'pendientes' && esAtendida) return false;
        if (filtroActual === 'atendidas' && !esAtendida) return false;
        if (query) {
          const textoPlano = normalizar(`${a.tipo} ${a.direccion}`);
          if (!textoPlano.includes(query)) return false;
        }
        return true;
      });

      if (contador) contador.textContent = `${filtradas.length} alerta${filtradas.length !== 1 ? 's' : ''}`;

      if (!filtradas.length) {
        contenedorLista.innerHTML = '<p class="lugar-desc mt-3" style="text-align:center;">No se encontraron alertas con estos filtros.</p>';
        return;
      }

      contenedorLista.innerHTML = filtradas.map((a) => {
        const esAtendida = a.estado === 'atendida';
        const sel = String(a.id) === activaId ? ' seleccionada' : '';
        return `
          <article id="tarjeta-${esc(a.id)}" class="ruta-opcion-tarjeta ${esAtendida ? 'alerta-tarjeta-verde' : 'alerta-tarjeta-roja'}${sel}">
            <div class="ruta-opcion-cabecera">
              <span class="ruta-opcion-titulo">Tipo: ${esc(a.tipo)}</span>
              <span class="${esAtendida ? 'ruta-insignia-segura' : 'ruta-insignia-peligro'}">${esAtendida ? 'Atendida' : 'Pendiente'}</span>
            </div>
            <p class="ruta-opcion-desc">Dirección: ${esc(a.direccion)}</p>
            <div class="ruta-opcion-cabecera mt-3">
              <span class="ruta-opcion-meta">Hora: ${esc(a.hora)}</span>
              <button type="button" class="btn-secundario btn-compacto btn-ver-alerta" data-id="${esc(a.id)}">Ver</button>
            </div>
          </article>`;
      }).join('');
    }

    async function cargarAlertas(campus) {
      campusActual = campus;
      alertasLista = await Repositorio.obtenerAlertasCampus(campusActual);
      limpiarDetalle();
      renderizarLista();
    }

    // Delegación de clics sobre las tarjetas generadas
    contenedorLista.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-ver-alerta');
      const card = e.target.closest('.ruta-opcion-tarjeta');
      const id = btn ? btn.dataset.id : (card ? card.id.replace('tarjeta-', '') : null);
      if (!id) return;
      const alerta = alertasLista.find((a) => String(a.id) === String(id));
      if (alerta) mostrarDetalle(alerta);
    });

    if (selectCampus) {
      selectCampus.addEventListener('change', () => cargarAlertas(selectCampus.value));
    }

    if (inputBuscador) {
      inputBuscador.addEventListener('input', renderizarLista);
    }

    if (botonesFiltro.length > 0) {
      botonesFiltro.forEach((btn) => {
        btn.addEventListener('click', () => {
          marcarFiltroActivo(botonesFiltro, btn);
          filtroActual = btn.dataset.filtro;
          renderizarLista();
        });
      });
    }

    if (ui.atender) {
      ui.atender.removeAttribute('onclick');
      ui.atender.addEventListener('click', async () => {
        const activa = alertasLista.find((a) => String(a.id) === activaId);
        if (!activa) return mostrarToast('Selecciona una alerta primero.');
        await Repositorio.marcarAlertaAtendida(activa.id);
        activa.estado = 'atendida';
        mostrarDetalle(activa);
        renderizarLista();
        mostrarToast('Alerta marcada como atendida');
      });
    }

    if (ui.coordinar) {
      ui.coordinar.addEventListener('click', () => {
        const activa = alertasLista.find((a) => String(a.id) === activaId);
        if (!activa) return mostrarToast('Selecciona una alerta para coordinar con la Policía (105).');
        mostrarToast(`Canal 105 notificado: ${activa.tipo} en ${activa.direccion}`);
      });
    }

    await cargarAlertas(campusActual);
  }

  // === PÁGINA: mapa-perimetral.html ===
  // Mapa perimetral
  function iniciarMapaPerimetral() {
    const contenedorMapa = $('mapa-zonas');
    if (!contenedorMapa) return;

    // Zonas de riesgo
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

    // Mapa Leaflet - Zonas
    const mapaZonas = crearMapa('mapa-zonas', [-12.0749, -77.0912], 15);
    const capaCirculos = L.layerGroup().addTo(mapaZonas);

    // Renderizar zonas
    function renderizarZonas(zonas) {
        capaCirculos.clearLayers();
        
        if (zonas.length === 0) {
            mostrarToast("No hay zonas que coincidan con los filtros seleccionados.");
            return;
        }

        zonas.forEach(zona => {
            const circulo = L.circle(zona.coordenadas, { radius: zona.radio, ...estilosRiesgo[zona.nivelRiesgo] });
            const riesgoBadge = zona.nivelRiesgo === 'alta' ? 'Alta (Rojo)' : (zona.nivelRiesgo === 'media' ? 'Media (Ámbar)' : 'Segura (Verde)');
            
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

    renderizarZonas(baseDatosZonas);

    // Aplicar filtros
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
                // Filtro de fechas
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

                // Filtro de hora e incidente
                let pasaHora = (valHora === 'todo') || (zona.franjaHoraria === 'todo') || (zona.franjaHoraria === valHora);
                let pasaIncidente = (valIncidente === 'todo') || (zona.tipoIncidente === 'ninguno') || (zona.tipoIncidente === valIncidente);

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

    // Panel de filtros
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

  // Datos base de analítica (demo; en producción se consultan en Supabase)
  const ANALITICA_BASE = {
    kpis: { total: '24', zonaCritica: 'Av. La Marina', horaPico: '20:00 - 23:00' },
    casos: [
      { id: 'Caso #104', incidente: 'Acoso', ubicacion: 'Av. La Marina', fecha: '15 Nov', hora: '21:40', zona: 'Zona Roja', nivel: 'roja' },
      { id: 'Caso #103', incidente: 'Poca luz', ubicacion: 'Ca. Escardó', fecha: '12 Nov', hora: '20:15', zona: 'Zona Amarilla', nivel: 'amarilla' },
      { id: 'Caso #102', incidente: 'Seguimiento', ubicacion: 'Paradero', fecha: '08 Nov', hora: '22:05', zona: 'Zona Roja', nivel: 'roja' }
    ]
  };

  // === PÁGINA: analitica.html ===
  // Analítica y exportación
  async function iniciarAnalitica() {
    const btnExportar = $('btnExportarPDF');
    const tbody = $('cuerpoTablaAnalitica') || qs('.tabla-contenedor tbody');
    if (!btnExportar && !tbody) return;

    const datosAnalitica = await Repositorio.obtenerAnaliticaCampus();
    const { kpis, casos } = datosAnalitica;

    // Renderizar KPIs
    const elTotal = $('kpiTotalIncidentes');
    const elZona = $('kpiZonaCritica');
    const elHora = $('kpiHoraPico');
    if (elTotal) elTotal.textContent = kpis.total;
    if (elZona) elZona.textContent = kpis.zonaCritica;
    if (elHora) elHora.textContent = kpis.horaPico;

    // Renderizar contador y filas de casos anonimizados
    const contadorReg = $('contadorCasosAnalitica');
    if (contadorReg) contadorReg.textContent = `${casos.length} registro${casos.length !== 1 ? 's' : ''}`;

    if (tbody) {
      tbody.innerHTML = casos.length ? casos.map((c) => {
        const claseZona = c.nivel === 'roja' ? 'ruta-insignia-peligro'
          : (c.nivel === 'amarilla' ? 'ruta-insignia-moderada' : 'ruta-insignia-segura');
        return `
          <tr>
            <td class="celda-destacada">${esc(c.id)}</td>
            <td>${esc(c.incidente)}</td>
            <td>${esc(c.ubicacion)}</td>
            <td>${esc(c.fecha)}</td>
            <td>${esc(c.hora)}</td>
            <td><span class="${claseZona}">${esc(c.zona)}</span></td>
          </tr>`;
      }).join('') : '<tr><td colspan="6" style="text-align:center; padding:24px;">No hay casos anonimizados registrados.</td></tr>';
    }

    if (!btnExportar) return;

    btnExportar.addEventListener('click', async () => {
        const spanTexto = btnExportar.querySelector('span');
        const textoOriginal = spanTexto ? spanTexto.textContent : 'Exportar PDF';

        // Estado de carga
        btnExportar.disabled = true;
        btnExportar.style.opacity = '0.7';
        if (spanTexto) spanTexto.textContent = 'Generando PDF...';

        try {
            // Inicializar jsPDF
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            // Márgenes y paleta
            const margenIzq = 14;
            let yPos = 20;
            const colorPrimario = [46, 63, 109];
            const colorVerde = [22, 163, 74];
            const colorTexto = [71, 85, 105];

            // Encabezado institucional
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

            // Extraer KPIs actuales
            const valTotal = kpis.total;
            const valZona = kpis.zonaCritica;
            const valHora = kpis.horaPico;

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

            // Tabla del PDF
            doc.setFontSize(12);
            doc.setTextColor(colorPrimario[0], colorPrimario[1], colorPrimario[2]);
            doc.setFont('helvetica', 'bold');
            doc.text('Registro de Casos Anonimizados', margenIzq, yPos);
            yPos += 4;

            const filasData = casos.map((c) => [c.id, c.incidente, c.ubicacion, c.fecha, c.hora, c.zona]);

            doc.autoTable({
                head: [['CASO', 'INCIDENTE', 'UBICACIÓN', 'FECHA', 'HORA', 'ZONA']],
                body: filasData,
                startY: yPos,
                theme: 'striped',
                headStyles: { fillColor: colorPrimario, textColor: [255, 255, 255] },
                styles: { font: 'helvetica', fontSize: 9, cellPadding: 4 }
            });

            // Guardar y descargar
            doc.save('Reporte_EllaAlerta_Analitica.pdf');
            mostrarToast('Reporte exportado exitosamente en formato PDF');
            
            // Guardar en historial asíncrono
            const fechaHora = new Date();
            const mesActual = fechaHora.toLocaleString('es-PE', { month: 'long' });
            const mesCapitalizado = mesActual.charAt(0).toUpperCase() + mesActual.slice(1);

            const nuevoRegistro = {
                id: 'pdf_' + Date.now(),
                nombre: `Reporte_Analitica_${fechaHora.toISOString().split('T')[0]}.pdf`,
                fechaCorta: fechaHora.toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }),
                mes: mesCapitalizado,
                filtro: 'Resumen Mensual (Todos)',
                peso: 'Aprox. 1.2 MB',
                snapshot: {
                    total: valTotal, zona: valZona, hora: valHora,
                    tabla: filasData
                }
            };

            await Repositorio.guardarHistorialPDF(nuevoRegistro);

        } catch (error) {
            console.error('Error generando PDF:', error);
            mostrarToast('Hubo un error al generar el archivo PDF.');
        } finally {
            // Restaurar botón
            btnExportar.disabled = false;
            btnExportar.style.opacity = '1';
            if (spanTexto) spanTexto.textContent = textoOriginal;
        }
    });
  }

  // === PÁGINA: seguridad/historial.html ===
  // Historial de reportes
  function iniciarHistorialReportes() {
    const contenedor = qs('.lista-reportes-pdf');
    const inputBuscar = qs('.caja-busqueda input');
    const selectMes = qs('.filtro-meses select');
    const btnGenerar = qs('.acciones-encabezado .btn-primario');
    
    if (!contenedor) return;

    let registrosHistorial = [];
    let pdfActualURL = null;
    let registroSeleccionado = null;

    // Botón generar PDF
    if (btnGenerar) {
        btnGenerar.addEventListener('click', () => location.href = 'analitica.html');
    }

    // Cargar registros
    async function cargarRegistros() {
        const registrosEjemplo = usarSupabase() ? [] : [
            { id: 'ej1', nombre: 'Reporte_incidencia.pdf', fechaCorta: '15 Nov 2026', mes: 'Noviembre', filtro: 'Últimos 7 días (Zona Roja)', peso: '1.2 MB', snapshot: null },
            { id: 'ej2', nombre: 'Reporte_semanal.pdf', fechaCorta: '08 Nov 2026', mes: 'Noviembre', filtro: 'Turno noche', peso: '980 KB', snapshot: null }
        ];
        const dinamicos = await Repositorio.obtenerHistorialPDF();
        
        registrosHistorial = [...dinamicos, ...registrosEjemplo];
        renderizarLista();
    }

    // Lista y filtros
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

        qsa('.btn-ver-pdf', contenedor).forEach(btn => btn.addEventListener('click', (e) => manejarAccionPDF(e.currentTarget.dataset.id, 'ver')));
        qsa('.btn-descargar-pdf', contenedor).forEach(btn => btn.addEventListener('click', (e) => manejarAccionPDF(e.currentTarget.dataset.id, 'descargar')));
    }

    if (inputBuscar) inputBuscar.addEventListener('input', renderizarLista);
    if (selectMes) selectMes.addEventListener('change', renderizarLista);

    // Reconstruir PDF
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

        if (!registro.snapshot) {
            doc.setFont('helvetica', 'italic');
            doc.text('(Este es un reporte archivado de ejemplo. No contiene datos dinámicos.)', margenIzq, yPos);
            return doc;
        }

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

    // Acciones ver y descargar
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
                
                const blob = doc.output('blob');
                if (pdfActualURL) URL.revokeObjectURL(pdfActualURL);
                pdfActualURL = URL.createObjectURL(blob);
                
                if (iframe) iframe.src = pdfActualURL + '#toolbar=0';
                
                abrirModal('modalVistaPDF');
            }
        }, 100);
    }

    // Modal vista previa PDF
    enlazarModal('btnCancelarPDF', 'btnCerrarModalPDF', 'modalVistaPDF');
    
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

    const limpiarMemoria = () => {
        const iframe = $('iframeVisorPDF');
        if (iframe) iframe.src = '';
        if (pdfActualURL) { URL.revokeObjectURL(pdfActualURL); pdfActualURL = null; }
    };
    on('btnCerrarModalPDF', 'click', limpiarMemoria);
    on('btnCancelarPDF', 'click', limpiarMemoria);

    // Iniciar historial
    cargarRegistros();
  }


  // === PÁGINA: seguridad/configuracion.html ===
  // Configuración perimetral de seguridad
  const SEG_PREFS_BASE = { sonido: true, radioCobertura: true, autoEscalar: true };
  function iniciarConfiguracionSeguridad() {
    const interruptores = [
      ['interruptorSonidoSeguridad', 'sonido', 'Notificaciones sonoras en escritorio'],
      ['interruptorRadioCobertura', 'radioCobertura', 'Radio de cobertura de 500m'],
      ['interruptorAutoEscalar', 'autoEscalar', 'Auto-escalado de alertas']
    ];
    if (!interruptores.some(([id]) => $(id))) return;

    const leerPrefs = () => ({ ...SEG_PREFS_BASE, ...(Almacen.leer(CLAVES.segPrefs) || {}) });
    const prefs = leerPrefs();

    interruptores.forEach(([id, clave, nombre]) => {
      const el = $(id);
      if (!el) return;
      el.checked = prefs[clave];
      el.addEventListener('change', () => {
        const actualizadas = { ...leerPrefs(), [clave]: el.checked };
        Almacen.guardar(CLAVES.segPrefs, actualizadas);
        // SUPABASE: await sb.from('preferencias_seguridad').upsert({ usuario_id: CTX.usuario.id, ...actualizadas });
        mostrarToast(`${nombre}: ${el.checked ? 'activado' : 'desactivado'}`);
      });
    });
  }

  // === PÁGINA: seguridad/perfil.html ===
  // Perfil del agente de seguridad
  function iniciarPerfilSeguridad() {
    const raiz = $('perfil-seguridad');
    if (!raiz) return;

    const inputNombre = $('segNombre');
    const inputCorreo = $('segCorreo');
    const inputTel = $('segTelefono');
    const elSede = $('segSede');
    const elTurno = $('segTurno');
    const avatar = $('segAvatar') || qs('.perfil-avatar-circulo');
    const tituloNombre = $('segNombreLado') || qs('.perfil-nombre-titulo');
    const codigoEl = $('segCodigo') || qs('.perfil-codigo-agente');
    const subtitulo = qs('.pagina-subtitulo');

    const pintar = () => {
      const u = CTX.usuario || {};
      const d = u.datos || {};
      const nombre = u.nombre || 'Carlos Alberto Mendoza Ríos';
      const correo = u.correo || 'seguridad.sanmiguel@upc.edu.pe';
      const codigo = d.codigoEmpleado || 'SEG-204';
      const telefono = d.telefonoSeguridad || '+51 987 654 321';
      const sede = d.sedeSeguridad || 'Campus UPC San Miguel';
      const turno = d.turno || 'Noche (19:00 - 07:00)';

      if (avatar) avatar.textContent = iniciales(nombre);
      if (tituloNombre) tituloNombre.textContent = nombre;
      if (codigoEl) codigoEl.textContent = `ID: ${codigo}`;
      if (subtitulo) subtitulo.textContent = `Datos personales, credenciales y horario de guardia asignado • ${sede}`;
      if (inputNombre) inputNombre.value = nombre;
      if (inputCorreo) inputCorreo.value = correo;
      if (inputTel) inputTel.value = telefono;
      if (elSede) elSede.textContent = sede;
      if (elTurno) elTurno.textContent = turno;
    };

    pintar();

    const btnGuardar = $('btnGuardarPerfilSeguridad') || qs('.acciones-encabezado .btn-primario');
    if (btnGuardar) {
      btnGuardar.addEventListener('click', async () => {
        const nombre = inputNombre ? inputNombre.value.trim() : '';
        const correo = inputCorreo ? inputCorreo.value.trim() : '';
        const telefono = inputTel ? inputTel.value.trim() : '';

        const nombreValido = nombre !== '';
        const correoValido = /^\S+@\S+\.\S+$/.test(correo);
        if (inputNombre) inputNombre.setAttribute('aria-invalid', String(!nombreValido));
        if (inputCorreo) inputCorreo.setAttribute('aria-invalid', String(!correoValido));
        if (!nombreValido || !correoValido) return mostrarToast('Revisa los campos marcados.');

        await actualizarUsuarioLocal({
          nombre,
          correo,
          datos: { telefonoSeguridad: telefono }
        });
        pintar();
        sincronizarMenuUsuario();
        mostrarToast('Cambios de perfil guardados.');
      });
    }

    on('btnCambiarFotoSeguridad', 'click', () => mostrarToast('Actualización de foto disponible al conectar Supabase Storage'));
    on('btnCambiarClaveSeguridad', 'click', () => {
      const correoActual = (inputCorreo && inputCorreo.value.trim()) || (CTX.usuario && CTX.usuario.correo) || '';
      mostrarToast(`Te enviamos un enlace de cambio de clave a ${correoActual}`);
    });
  }

  // === PÁGINA: login.html (bloque heredado: login.html hoy carga auth.js, no app.js) ===
  // Público - Login
  const DESTINOS_LOGIN = {
    estudiante: 'estudiante/alerta.html',
    red_apoyo: 'red-confianza/monitoreo-en-vivo.html',
    'red-apoyo': 'red-confianza/monitoreo-en-vivo.html',
    seguridad: 'seguridad/bandeja-alerta.html'
  };
  // Ingresar por perfil
  function ingresar(perfil) {
    const sel = $('perfil');
    const clave = perfil || (sel && sel.value);
    const destino = DESTINOS_LOGIN[clave];
    if (!destino) return mostrarToast('Selecciona un perfil para ingresar.');
    location.href = CTX.raiz + destino;
  }
  // Enlazar login
  function iniciarLogin() {
    window.ingresar = ingresar;
    const formulario = $('formLogin');
    if (formulario) formulario.addEventListener('submit', (e) => { e.preventDefault(); ingresar(); });
    else on('btnIngresar', 'click', () => ingresar());
  }


  // === PÁGINAS: todas las que cargan app.js (estudiante/, red-confianza/ y seguridad/) ===
  // Arranque de página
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
      'monitoreo-en-vivo': iniciarMonitoreoEnVivo,
      'sala-crisis': iniciarSalaCrisis,
      'centro-avisos': iniciarCentroAvisos,
      'configuracion': iniciarConfiguracionApoyo,
      'mi-cuenta': iniciarMiCuenta,
      'gestion-invitaciones': iniciarGestionInvitaciones
    },
    'seguridad': {
      'bandeja-alerta': iniciarBandejaAlertas,
      'bandeja-alertas': iniciarBandejaAlertas,
      'mapa-perimetral': iniciarMapaPerimetral,
      'analitica': iniciarAnalitica,
      'historial': iniciarHistorialReportes,
      'configuracion': iniciarConfiguracionSeguridad,
      'perfil': iniciarPerfilSeguridad
    },
    'publico': {
      'login': iniciarLogin
    }
  };

  // Ejecutar con manejo de errores (soporta funciones síncronas y asíncronas)
  function ejecutar(nombre, fn) {
    try {
      const res = fn();
      if (res && typeof res.catch === 'function') {
        res.catch((err) => console.error(`[EllaAlerta] Error en ${nombre}:`, err));
      }
    } catch (err) {
      console.error(`[EllaAlerta] Error en ${nombre}:`, err);
    }
  }

  // Iniciar aplicación
  async function iniciar() {
    // Validar sesión y rol antes de cargar cualquier pantalla interna
    if (CTX.segmento !== 'publico') {
      const usuario = await verificarSesion();
      if (!usuario) return;
    }

    // Inicio global
    ejecutar('capas', iniciarCapas);
    ejecutar('menú', iniciarMenu);
    ejecutar('cerrar sesión', iniciarCerrarSesion);
    sincronizarMenuUsuario();
    if (CTX.segmento === 'estudiante') await actualizarInsigniaContactos();

    // Inicio por página
    const iniciarPagina = (PAGINAS[CTX.segmento] || {})[CTX.pagina];
    if (typeof iniciarPagina === 'function') ejecutar(`${CTX.segmento}/${CTX.pagina}`, iniciarPagina);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();