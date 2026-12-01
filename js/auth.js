// === PÁGINAS: login.html, registro.html ===
// Autenticación simulada
(function () {
  'use strict';

  var K_USUARIOS = 'ea_usuarios';
  var K_SESION = 'ea_uid';

  // Rutas por carpeta
  var EN_SUBCARPETA = /\/(estudiante|seguridad|red-confianza)\//.test(location.pathname);
  var RAIZ = EN_SUBCARPETA ? '../' : '';

  // Destinos por rol
  var DESTINO = {
    estudiante: 'estudiante/rutas.html',
    apoyo: 'red-confianza/centro-monitoreo.html',
    seguridad: 'seguridad/bandeja-alerta.html'
  };
  var DESTINO_TRAS_REGISTRO = 'estudiante/entrenamiento.html';

  // Usuarios demo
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
  function cerrarSesion() {
    try { sessionStorage.removeItem(K_SESION); } catch (e) {}
    location.href = RAIZ + 'index.html';
  }

  // === PÁGINA: login.html ===
  // Validar inicio de sesión
  async function iniciarSesion(correo, clave) {
    await sembrar();
    var hash = await hashClave(clave);
    var c = correo.trim().toLowerCase();
    return leerUsuarios().filter(function (u) { return u.correo === c && u.clave === hash; })[0] || null;
  }

  // === PÁGINA: registro.html ===
  // Registro de estudiantes
  async function registrarEstudiante(datos) {
    await sembrar();
    var correo = datos.correo.trim().toLowerCase();
    if (!/@upc\.edu\.pe$/.test(correo)) return { error: 'Las estudiantes deben registrarse con su correo institucional @upc.edu.pe.' };
    if (datos.clave.length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' };
    if (leerUsuarios().some(function (u) { return u.correo === correo; })) return { error: 'Este correo ya está registrado. Inicia sesión.' };
    var usuario = {
      id: idNuevo(), nombre: datos.nombre.trim(), correo: correo,
      clave: await hashClave(datos.clave), rol: 'estudiante', activo: true,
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

  // === PÁGINA: login.html ===
  // Formulario de login
  function enlazarLogin() {
    var form = $('#formLogin');
    if (!form) return;

    var demo = $('#perfilDemo');
    if (demo) demo.addEventListener('change', function () {
      var d = DEMO[demo.value];
      if (!d) return;
      form.correo.value = d.correo;
      form.clave.value = d.clave;
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var u = await iniciarSesion(form.correo.value, form.clave.value);
      if (!u) return mostrarError('Correo o contraseña incorrectos. Verifica tus datos.');
      abrirSesion(u, DESTINO[u.rol] || 'index.html');
    });

    var olvide = $('#btnOlvideClave');
    if (olvide) olvide.addEventListener('click', function () {
      notificar('Se ha enviado un enlace de recuperación a tu correo registrado.');
    });
  }

  // === PÁGINA: registro.html ===
  // Formulario de registro
  function enlazarRegistro() {
    var form = $('#formRegistro');
    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var r = await registrarEstudiante({ nombre: form.nombre.value, correo: form.correo.value, clave: form.clave.value });
      if (r.error) return mostrarError(r.error);
      abrirSesion(r.usuario, DESTINO_TRAS_REGISTRO);
    });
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

    if (btnContinuar) {
        btnContinuar.addEventListener('click', function () {
            var inputSeleccionado = document.querySelector('input[name="perfil"]:checked');
            if (!inputSeleccionado) return;

            var perfil = inputSeleccionado.value;
            
            if (perfil === 'estudiante') {
                window.location.href = 'registro.html';
            } else {
                notificar(perfil === 'apoyo' 
                    ? 'Las cuentas de Red de Apoyo se crean por invitación de una estudiante.'
                    : 'Las cuentas de Seguridad son provistas por la administración de la UPC.');
            }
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
  function iniciar() {
    // Iniciar enlaces
    enlazarLogin();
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
