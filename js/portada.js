/* =========================================================
   PORTADA · EllaAlerta
   Carruseles de index.html ("¿Cómo funciona?" y "Beneficios por perfil").
   Marcado esperado:
     [data-carrusel] > [data-carrusel-prev] + .carrusel-pista + [data-carrusel-next]
========================================================= */
(function () {
  'use strict';

  var reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var INTERVALO_MS = 5000;

  function iniciarCarrusel(carrusel) {
    var pista = carrusel.querySelector('.carrusel-pista');
    var btnPrev = carrusel.querySelector('[data-carrusel-prev]');
    var btnNext = carrusel.querySelector('[data-carrusel-next]');
    if (!pista || !btnPrev || !btnNext) return;

    var tarjetas = Array.prototype.slice.call(pista.children);
    var activa = 0;
    var temporizador = null;
    var pendiente = false;

    function irA(indice) {
      activa = (indice + tarjetas.length) % tarjetas.length;
      var destino = pista.scrollLeft + tarjetas[activa].getBoundingClientRect().left - pista.getBoundingClientRect().left;
      pista.scrollTo({ left: destino, behavior: reducirMovimiento ? 'auto' : 'smooth' });
    }

    function iniciarAuto() {
      if (reducirMovimiento || temporizador) return;
      temporizador = setInterval(function () { irA(activa + 1); }, INTERVALO_MS);
    }
    function pausarAuto() {
      clearInterval(temporizador);
      temporizador = null;
    }

    /* Mantiene "activa" sincronizada cuando la persona desliza con el dedo */
    pista.addEventListener('scroll', function () {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(function () {
        var izquierda = pista.getBoundingClientRect().left;
        var mejor = 0;
        tarjetas.forEach(function (t, i) {
          if (Math.abs(t.getBoundingClientRect().left - izquierda) <
              Math.abs(tarjetas[mejor].getBoundingClientRect().left - izquierda)) mejor = i;
        });
        activa = mejor;
        pendiente = false;
      });
    });

    btnPrev.addEventListener('click', function () { irA(activa - 1); });
    btnNext.addEventListener('click', function () { irA(activa + 1); });

    /* Accesibilidad: el movimiento automático se detiene al interactuar */
    carrusel.addEventListener('mouseenter', pausarAuto);
    carrusel.addEventListener('mouseleave', iniciarAuto);
    carrusel.addEventListener('focusin', pausarAuto);
    carrusel.addEventListener('focusout', iniciarAuto);

    iniciarAuto();
  }

  document.querySelectorAll('[data-carrusel]').forEach(iniciarCarrusel);
})();
