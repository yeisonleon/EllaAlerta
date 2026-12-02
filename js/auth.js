// === PÁGINAS: login.html, registro.html, seleccion-perfil.html ===
// Autenticación simulada con verificación de correo (preparada para Supabase)
(function () {
  'use strict';

  // === CONFIGURACIÓN ===
  // Si window.sb está configurado (js/supabase-client.js), usa Supabase Auth; de lo contrario, modo demo local
  var USAR_SUPABASE = !!(window.sb && window.EllaSupabase && window.EllaSupabase.configurado);
  var MODO_DEMO = !USAR_SUPABASE;
  var ESPERA_REENVIO_S = 60;

  var K_USUARIOS = 'ea_usuarios';
  var K_SESION = 'ea_uid';
  var K_PENDIENTE = 'ea_pendiente';

  // Rutas por carpeta
  var EN_SUBCARPETA = /\/(estudiante|seguridad|red-confianza)\//.test(location.pathname);
  var RAIZ = EN_SUBCARPETA ? '../' : '';

  // Destinos por rol
  var DESTINO = {
    estudiante: 'estudiante/rutas.html',
    apoyo: 'red-confianza/monitoreo-en-vivo.html',
    seguridad: 'seguridad/bandeja-alerta.html'
  };
  // Primer ingreso de una estudiante: tutorial obligatorio
  var DESTINO_PRIMER_INGRESO = 'estudiante/entrenamiento.html';
  // Página a la que llega la persona al pulsar el enlace del correo
  var PAGINA_TRAS_VERIFICAR = 'login.html?verificado=1';

  // Reglas por rol: dominios de correo permitidos (null = cualquiera)
  var REGLAS_ROL = {
    estudiante: { dominios: ['upc.edu.pe'], aviso: 'Las estudiantes deben registrarse con su correo institucional @upc.edu.pe.' },
    apoyo: { dominios: null, aviso: '' },
    seguridad: { dominios: ['upc.edu.pe', 'seguridad-upc.edu.pe'], aviso: 'El personal de seguridad debe registrarse con su correo corporativo de la UPC.' }
  };

  // Textos del formulario de registro según el rol
  var TEXTOS_ROL = {
    estudiante: {
      titulo: 'Crea tu cuenta de estudiante',
      ayuda: 'Usa tu correo institucional @upc.edu.pe.',
      correoEtiqueta: 'Correo institucional (@upc.edu.pe)',
      correoPlaceholder: 'u2025xxxxx@upc.edu.pe'
    },
    apoyo: {
      titulo: 'Crea tu cuenta de Red de apoyo',
      ayuda: 'Solo necesitas tus datos básicos. Te vincularás con una estudiante después de iniciar sesión.',
      correoEtiqueta: 'Correo electrónico',
      correoPlaceholder: 'nombre@correo.com'
    },
    seguridad: {
      titulo: 'Crea tu cuenta de Seguridad Patrimonial',
      ayuda: 'Usa tu correo corporativo de la UPC.',
      correoEtiqueta: 'Correo corporativo',
      correoPlaceholder: 'usuario@upc.edu.pe'
    }
  };

  // Usuarios demo (ya verificados)
  var DEMO = {
    estudiante: { nombre: 'Daniela Mendoza', correo: 'u202512345@upc.edu.pe', clave: '12345678' },
    apoyo: { nombre: 'Rosa Quispe', correo: 'yeison.apoyo@gmail.com', clave: '12345678' },
    seguridad: { nombre: 'Seguridad Patrimonial San Miguel', correo: 'seguridad.sanmiguel@upc.edu.pe', clave: '12345678' }
  };

  // Selector abreviado
  function $(sel, raiz) { return (raiz || document).querySelector(sel); }

  // Almacenamiento local
  function leerUsuarios() {
    try { return JSON.parse(localStorage.getItem(K_USUARIOS) || '[]'); } catch (e) { return []; }
  }
  function guardarUsuarios(lista) {
    try { localStorage.setItem(K_USUARIOS, JSON.stringify(lista)); } catch (e) {}
  }
  function idNuevo() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function buscarPorCorreo(correo) {
    var c = String(correo || '').trim().toLowerCase();
    return leerUsuarios().filter(function (u) { return u.correo === c; })[0] || null;
  }
  // Las cuentas creadas antes de esta versión no tienen el campo: se consideran verificadas
  function estaVerificado(u) { return u.verificado !== false; }

  // Hash de clave
  async function hashClave(texto) {
    if (window.crypto && crypto.subtle) {
      var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
    var h = 5381;
    for (var i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) | 0;
    return 'djb2-' + (h >>> 0).toString(16);
  }

  // Sembrar usuarios demo
  async function sembrar() {
    if (leerUsuarios().length) return;
    var lista = [];
    for (var rol in DEMO) {
      lista.push({
        id: idNuevo(), nombre: DEMO[rol].nombre, correo: DEMO[rol].correo,
        clave: await hashClave(DEMO[rol].clave), rol: rol, activo: true,
        verificado: true, primerIngreso: false, datos: {},
        creado: new Date().toISOString()
      });
    }
    guardarUsuarios(lista);
  }

  // Sesión de usuario
  function usuarioActual() {
    try {
      var id = sessionStorage.getItem(K_SESION);
      return leerUsuarios().filter(function (u) { return u.id === id && u.activo; })[0] || null;
    } catch (e) { return null; }
  }
  function abrirSesion(usuario, destino) {
    try { sessionStorage.setItem(K_SESION, usuario.id); } catch (e) {}
    location.href = RAIZ + destino;
  }
  async function cerrarSesion() {
    if (USAR_SUPABASE) {
      try { await window.sb.auth.signOut(); } catch (e) {}
    }
    try { sessionStorage.removeItem(K_SESION); } catch (e) {}
    location.href = RAIZ + 'index.html';
  }

  // === VERIFICACIÓN DE CORREO ===
  // Reenviar el correo de verificación
  async function reenviarVerificacion(correo) {
    if (USAR_SUPABASE) {
      var res = await window.sb.auth.resend({
        type: 'signup',
        email: String(correo || '').trim().toLowerCase(),
        options: { emailRedirectTo: location.origin + '/' + PAGINA_TRAS_VERIFICAR }
      });
      if (res.error) return { error: res.error.message || 'No se pudo reenviar el correo.' };
      return { ok: true };
    }
    var u = buscarPorCorreo(correo);
    if (!u || estaVerificado(u)) return { error: 'No hay una verificación pendiente para este correo.' };
    return { ok: true };
  }

  // Simular el clic en el enlace del correo (SOLO demo; en Supabase lo hace el enlace real)
  function confirmarCorreoDemo(correo) {
    var lista = leerUsuarios();
    var c = String(correo || '').trim().toLowerCase();
    lista.forEach(function (u) { if (u.correo === c) u.verificado = true; });
    guardarUsuarios(lista);
    try { sessionStorage.removeItem(K_PENDIENTE); } catch (e) {}
    location.href = RAIZ + PAGINA_TRAS_VERIFICAR;
  }

  // === PÁGINA: login.html ===
  // Validar inicio de sesión (devuelve { usuario } o { error })
  async function iniciarSesion(correo, clave, rol) {
    var correoNorm = String(correo || '').trim().toLowerCase();
    if (USAR_SUPABASE) {
      var res = await window.sb.auth.signInWithPassword({ email: correoNorm, password: clave });
      if (res.error) {
        if (/email not confirmed/i.test(res.error.message || '')) {
          return { error: 'no_verificado', correo: correoNorm };
        }
        return { error: 'credenciales' };
      }
      var perfilRes = await window.sb.from('perfiles').select('*').eq('id', res.data.user.id).single();
      var perfil = perfilRes.data;
      if (!perfil || !perfil.activo) {
        await window.sb.auth.signOut();
        return { error: 'credenciales' };
      }
      if (rol && perfil.rol !== rol) {
        await window.sb.auth.signOut();
        return { error: 'rol_incorrecto' };
      }
      return {
        usuario: {
          id: perfil.id,
          nombre: perfil.nombre,
          correo: perfil.correo,
          rol: perfil.rol,
          activo: perfil.activo,
          primerIngreso: !!perfil.primer_ingreso,
          datos: perfil.datos || {}
        }
      };
    }

    await sembrar();
    var hash = await hashClave(clave);
    var u = buscarPorCorreo(correoNorm);
    if (!u || u.clave !== hash) return { error: 'credenciales' };
    if (!estaVerificado(u)) return { error: 'no_verificado', correo: u.correo };
    if (rol && u.rol !== rol) return { error: 'rol_incorrecto' };
    return { usuario: u };
  }

  // === PÁGINA: registro.html ===
  // Registro de los 3 segmentos (no abre sesión: primero se verifica el correo)
  async function registrarUsuario(datos) {
    var regla = REGLAS_ROL[datos.rol];
    if (!regla) return { error: 'Selecciona un perfil para continuar.' };
    var correo = datos.correo.trim().toLowerCase();
    if (regla.dominios) {
      var dominio = correo.split('@')[1] || '';
      if (regla.dominios.indexOf(dominio) === -1) return { error: regla.aviso };
    }
    if (datos.clave.length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' };

    if (USAR_SUPABASE) {
      var meta = Object.assign({ nombre: datos.nombre.trim(), rol: datos.rol }, datos.extras || {});
      var res = await window.sb.auth.signUp({
        email: correo,
        password: datos.clave,
        options: {
          data: meta,
          emailRedirectTo: location.origin + '/' + PAGINA_TRAS_VERIFICAR
        }
      });
      if (res.error) {
        if (/already registered/i.test(res.error.message || '')) {
          return { error: 'Este correo ya está registrado. Inicia sesión.' };
        }
        return { error: res.error.message || 'No se pudo completar el registro.' };
      }
      return {
        usuario: {
          id: res.data && res.data.user ? res.data.user.id : idNuevo(),
          nombre: datos.nombre.trim(),
          correo: correo,
          rol: datos.rol,
          verificado: false
        }
      };
    }

    await sembrar();
    if (buscarPorCorreo(correo)) return { error: 'Este correo ya está registrado. Inicia sesión.' };
    var usuario = {
      id: idNuevo(), nombre: datos.nombre.trim(), correo: correo,
      clave: await hashClave(datos.clave), rol: datos.rol, activo: true,
      verificado: false, primerIngreso: datos.rol === 'estudiante', datos: datos.extras || {},
      creado: new Date().toISOString()
    };
    guardarUsuarios(leerUsuarios().concat([usuario]));
    return { usuario: usuario };
  }

  // === PÁGINAS: login.html, registro.html, seleccion-perfil.html ===
  // Interfaz de usuario
  var tNotificacion = null;
  function notificar(mensaje) {
    var caja = $('#notificacionGlobal');
    if (!caja) return;
    caja.textContent = mensaje;
    caja.classList.add('visible');
    clearTimeout(tNotificacion);
    tNotificacion = setTimeout(function () { caja.classList.remove('visible'); }, 3500);
  }
  function mostrarError(mensaje) {
    var p = $('#authError');
    if (!p) return;
    p.textContent = mensaje;
    p.classList.remove('oculto');
  }
  function ocultarError() {
    var p = $('#authError');
    if (p) p.classList.add('oculto');
  }

  // Botón de reenvío con espera para evitar spam de correos
  function iniciarEsperaReenvio(btn) {
    if (!btn) return;
    var etiqueta = btn.getAttribute('data-etiqueta') || btn.textContent;
    btn.setAttribute('data-etiqueta', etiqueta);
    var restante = ESPERA_REENVIO_S;
    btn.disabled = true;
    btn.textContent = 'Reenviar en ' + restante + ' s';
    var t = setInterval(function () {
      restante--;
      if (restante <= 0) {
        clearInterval(t);
        btn.disabled = false;
        btn.textContent = etiqueta;
      } else {
        btn.textContent = 'Reenviar en ' + restante + ' s';
      }
    }, 1000);
  }

  // === PÁGINA: login.html ===
  // Formulario de login
  var MENSAJES_LOGIN = {
    credenciales: 'Correo o contraseña incorrectos. Verifica tus datos.',
    rol_incorrecto: 'Esta cuenta no pertenece al perfil seleccionado. Elige el perfil correcto.'
  };
  var PLACEHOLDER_CORREO = {
    estudiante: 'u2025xxxxx@upc.edu.pe',
    apoyo: 'nombre@correo.com',
    seguridad: 'usuario@upc.edu.pe'
  };

  function enlazarLogin() {
    var form = $('#formLogin');
    if (!form) return;

    var selPerfil = $('#perfilLogin');
    var avisoVerificado = $('#avisoVerificado');
    var avisoPendiente = $('#avisoVerificacion');
    var btnReenviar = $('#btnReenviarLogin');
    var btnSimular = $('#btnSimularLogin');
    var correoPendiente = '';

    // Llegada desde el enlace del correo
    if (avisoVerificado && /[?&]verificado=1/.test(location.search)) avisoVerificado.classList.remove('oculto');

    // Cambiar de perfil: campos siempre vacíos y limpios
    if (selPerfil) selPerfil.addEventListener('change', function () {
      form.correo.value = '';
      form.clave.value = '';
      form.clave.type = 'password';
      var ojo = $('[data-ver-clave="loginClave"]');
      if (ojo) { ojo.setAttribute('aria-pressed', 'false'); ojo.setAttribute('aria-label', 'Mostrar contraseña'); }
      form.correo.placeholder = PLACEHOLDER_CORREO[selPerfil.value] || PLACEHOLDER_CORREO.estudiante;
      ocultarError();
      if (avisoPendiente) avisoPendiente.classList.add('oculto');
      if (avisoVerificado) avisoVerificado.classList.add('oculto');
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      ocultarError();
      if (avisoPendiente) avisoPendiente.classList.add('oculto');
      var r = await iniciarSesion(form.correo.value, form.clave.value, selPerfil ? selPerfil.value : '');
      if (r.error === 'no_verificado') {
        correoPendiente = r.correo;
        if (avisoPendiente) avisoPendiente.classList.remove('oculto');
        if (btnSimular && MODO_DEMO) btnSimular.classList.remove('oculto');
        return;
      }
      if (r.error) return mostrarError(MENSAJES_LOGIN[r.error]);
      var u = r.usuario;
      // Primer ingreso de una estudiante: tutorial obligatorio
      if (u.rol === 'estudiante' && u.primerIngreso) {
        if (USAR_SUPABASE) {
          await window.sb.from('perfiles').update({ primer_ingreso: false }).eq('id', u.id);
        } else {
          var lista = leerUsuarios();
          lista.forEach(function (x) { if (x.id === u.id) x.primerIngreso = false; });
          guardarUsuarios(lista);
        }
        return abrirSesion(u, DESTINO_PRIMER_INGRESO);
      }
      abrirSesion(u, DESTINO[u.rol] || 'index.html');
    });

    if (btnReenviar) btnReenviar.addEventListener('click', async function () {
      var r = await reenviarVerificacion(correoPendiente);
      if (r.error) return notificar(r.error);
      notificar('Te enviamos un nuevo enlace de verificación a ' + correoPendiente + '.');
      iniciarEsperaReenvio(btnReenviar);
    });

    if (btnSimular) btnSimular.addEventListener('click', function () { confirmarCorreoDemo(correoPendiente); });

    var olvide = $('#btnOlvideClave');
    if (olvide) olvide.addEventListener('click', async function () {
      var correoRec = form.correo.value.trim().toLowerCase();
      if (USAR_SUPABASE) {
        if (!correoRec) return mostrarError('Escribe tu correo electrónico para enviarte el enlace de recuperación.');
        await window.sb.auth.resetPasswordForEmail(correoRec, {
          redirectTo: location.origin + '/login.html'
        });
      }
      notificar('Se ha enviado un enlace de recuperación a tu correo registrado.');
    });
  }

  // === PÁGINA: registro.html ===
  // Formulario de registro
  function rolSeleccionado(form) {
    var r = form.querySelector('input[name="perfil"]:checked');
    return r ? r.value : 'estudiante';
  }

  // Mostrar solo los campos del rol elegido (los ocultos se desactivan para no exigirlos)
  function aplicarRol(form, rol) {
    var t = TEXTOS_ROL[rol];
    form.querySelectorAll('.auth-rol-opcion').forEach(function (op) {
      var sel = op.querySelector('input').value === rol;
      op.classList.toggle('seleccionada', sel);
    });
    form.querySelectorAll('[data-rol-campos]').forEach(function (bloque) {
      var activo = bloque.getAttribute('data-rol-campos') === rol;
      bloque.hidden = !activo;
      bloque.querySelectorAll('input, select, textarea').forEach(function (c) { c.disabled = !activo; });
    });
    // Notas informativas por rol (sin campos): se muestra solo la del rol elegido
    form.querySelectorAll('[data-rol-nota]').forEach(function (nota) {
      nota.hidden = nota.getAttribute('data-rol-nota') !== rol;
    });
    $('#regTitulo').textContent = t.titulo;
    $('#regAyuda').textContent = t.ayuda;
    $('#regCorreoEtiqueta').textContent = t.correoEtiqueta;
    form.correo.placeholder = t.correoPlaceholder;
    ocultarError();
  }

  // Leer los campos específicos del rol elegido
  function leerExtras(form, rol) {
    var extras = {};
    form.querySelectorAll('[data-rol-campos="' + rol + '"] [name]').forEach(function (c) {
      extras[c.name] = String(c.value).trim();
    });
    return extras;
  }

  // Vista "Revisa tu correo"
  function mostrarVistaVerificacion(correo) {
    var vistaForm = $('#formRegistro');
    var vista = $('#vistaVerificacion');
    if (!vista) return;
    var spanCorreo = $('#correoVerificacion');
    if (spanCorreo) spanCorreo.textContent = correo;
    if (vistaForm) vistaForm.classList.add('oculto');
    vista.classList.remove('oculto');
    var demo = $('#bloqueDemoVerificacion');
    if (demo && MODO_DEMO) demo.classList.remove('oculto');
    try { sessionStorage.setItem(K_PENDIENTE, correo); } catch (e) {}
    var titulo = $('#tituloVerificacion');
    if (titulo) titulo.focus();
  }

  function enlazarRegistro() {
    var form = $('#formRegistro');
    if (!form) return;

    // Perfil inicial (viene de seleccion-perfil.html?perfil=...)
    var m = location.search.match(/[?&]perfil=(estudiante|apoyo|seguridad)/);
    var inicial = m ? m[1] : 'estudiante';
    var radio = form.querySelector('input[name="perfil"][value="' + inicial + '"]');
    if (radio) radio.checked = true;
    aplicarRol(form, inicial);

    form.querySelectorAll('input[name="perfil"]').forEach(function (r) {
      r.addEventListener('change', function () { aplicarRol(form, rolSeleccionado(form)); });
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      ocultarError();
      var rol = rolSeleccionado(form);
      var r = await registrarUsuario({
        rol: rol, nombre: form.nombre.value, correo: form.correo.value, clave: form.clave.value,
        extras: leerExtras(form, rol)
      });
      if (r.error) return mostrarError(r.error);
      form.reset();
      form.querySelector('input[name="perfil"][value="' + rol + '"]').checked = true;
      aplicarRol(form, rol);
      mostrarVistaVerificacion(r.usuario.correo);
    });

    // Botones de la vista de verificación
    var btnReenviar = $('#btnReenviarRegistro');
    var btnSimular = $('#btnSimularRegistro');
    var btnOtro = $('#btnOtroCorreo');
    var correoEl = $('#correoVerificacion');

    if (btnReenviar) btnReenviar.addEventListener('click', async function () {
      var correo = correoEl ? correoEl.textContent : '';
      var r = await reenviarVerificacion(correo);
      if (r.error) return notificar(r.error);
      notificar('Te enviamos un nuevo enlace de verificación a ' + correo + '.');
      iniciarEsperaReenvio(btnReenviar);
    });
    if (btnSimular) btnSimular.addEventListener('click', function () {
      confirmarCorreoDemo(correoEl ? correoEl.textContent : '');
    });
    if (btnOtro) btnOtro.addEventListener('click', function () {
      try { sessionStorage.removeItem(K_PENDIENTE); } catch (e) {}
      $('#vistaVerificacion').classList.add('oculto');
      form.classList.remove('oculto');
    });

    // Si se recarga la página con una verificación pendiente, se vuelve a mostrar el aviso
    try {
      var pendiente = sessionStorage.getItem(K_PENDIENTE);
      var u = pendiente && buscarPorCorreo(pendiente);
      if (u && !estaVerificado(u)) mostrarVistaVerificacion(u.correo);
    } catch (e) {}
  }

  // === PÁGINA: seleccion-perfil.html ===
  // Selección de perfil
  function enlazarSeleccionPerfil() {
    var form = $('#formSeleccionPerfil');
    if (!form) return;

    var tarjetas = document.querySelectorAll('.opcion-perfil-tarjeta');
    var btnContinuar = $('#btnContinuarRegistro');

    tarjetas.forEach(function (t) {
      t.addEventListener('click', function () {
        tarjetas.forEach(function (x) {
          x.classList.remove('seleccionada');
          var radioIcon = x.querySelector('.opcion-perfil-radio');
          if (radioIcon) radioIcon.innerHTML = '';
        });

        t.classList.add('seleccionada');
        var radioIcon = t.querySelector('.opcion-perfil-radio');
        if (radioIcon) {
          radioIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        }

        var input = t.querySelector('input');
        if (input) input.checked = true;
      });
    });

    // Los 3 perfiles se registran en registro.html con sus campos propios
    if (btnContinuar) {
      btnContinuar.addEventListener('click', function () {
        var inputSeleccionado = document.querySelector('input[name="perfil"]:checked');
        if (!inputSeleccionado) return;
        window.location.href = 'registro.html?perfil=' + encodeURIComponent(inputSeleccionado.value);
      });
    }
  }

  // === PÁGINAS: login.html, registro.html ===
  // Mostrar u ocultar clave
  function enlazarVerClave() {
    document.querySelectorAll('[data-ver-clave]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var campo = document.getElementById(btn.getAttribute('data-ver-clave'));
        if (!campo) return;
        var oculto = campo.type === 'password';
        campo.type = oculto ? 'text' : 'password';
        btn.setAttribute('aria-label', oculto ? 'Ocultar contraseña' : 'Mostrar contraseña');
        btn.setAttribute('aria-pressed', String(oculto));
      });
    });
  }

  // === PÁGINAS: ninguna de las que cargan auth.js (los botones están en las pantallas internas, que cierran sesión desde app.js) ===
  // Botones cerrar sesión
  function enlazarCerrarSesion() {
    document.querySelectorAll('#btnCerrarSesion, .cuenta-cerrar-sesion').forEach(function (b) {
      b.addEventListener('click', cerrarSesion);
    });
  }


  // === PÁGINAS: index.html, login.html, registro.html, seleccion-perfil.html ===

  // === VENTANA FLOTANTE: Ver credenciales de prueba en login.html ===
  function enlazarCredencialesDemo() {
    var btnAbrir = document.getElementById('btnCredencialesDemo');
    var modal = document.getElementById('modalCredencialesDemo');
    if (!btnAbrir || !modal) return;

    var btnCerrar = document.getElementById('btnCerrarCredencialesDemo');
    var btnAceptar = document.getElementById('btnAceptarCredencialesDemo');
    var focoAnterior = null;

    function abrirModalDemo() {
      focoAnterior = document.activeElement;
      modal.classList.add('abierto');
      if (btnAceptar) btnAceptar.focus();
    }

    function cerrarModalDemo() {
      modal.classList.remove('abierto');
      if (focoAnterior && typeof focoAnterior.focus === 'function') focoAnterior.focus();
    }

    btnAbrir.addEventListener('click', abrirModalDemo);
    if (btnCerrar) btnCerrar.addEventListener('click', cerrarModalDemo);
    if (btnAceptar) btnAceptar.addEventListener('click', cerrarModalDemo);

    modal.addEventListener('click', function (e) {
      if (e.target === modal) cerrarModalDemo();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('abierto')) cerrarModalDemo();
    });

    modal.querySelectorAll('.btn-usar-credencial').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var form = document.getElementById('formLogin');
        var selPerfil = document.getElementById('perfilLogin');
        if (selPerfil && btn.dataset.perfil) {
          selPerfil.value = btn.dataset.perfil;
          selPerfil.dispatchEvent(new Event('change'));
        }
        if (form) {
          if (form.correo && btn.dataset.correo) form.correo.value = btn.dataset.correo;
          if (form.clave && btn.dataset.clave) form.clave.value = btn.dataset.clave;
        }
        ocultarError();
        cerrarModalDemo();
        notificar('Credenciales cargadas para ' + (btn.dataset.perfil || 'la cuenta'));
      });
    });
  }

  function iniciar() {
    // Iniciar enlaces
    enlazarLogin();
    enlazarCredencialesDemo();
    enlazarRegistro();
    enlazarSeleccionPerfil();
    enlazarVerClave();
    enlazarCerrarSesion();
  }

  // API pública
  window.EllaAuth = { cerrarSesion: cerrarSesion, usuarioActual: usuarioActual, notificar: notificar };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
