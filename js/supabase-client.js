// === CLIENTE SUPABASE CENTRALIZADO ===
// Reemplaza SUPABASE_URL y SUPABASE_ANON_KEY con los valores de tu proyecto en:
// Supabase Dashboard -> Project Settings -> API
(function () {
  'use strict';

  var SUPABASE_URL = 'https://robmltppuxfxbwtxibzg.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_zaj6gnp-mPx9ODxCCYteiA_W6W3MEPS';

  var configurado = SUPABASE_URL.indexOf('TU-PROYECTO') === -1 &&
                    SUPABASE_ANON_KEY.indexOf('TU-SUPABASE-ANON-KEY') === -1;

  var cliente = null;
  if (configurado && window.supabase && typeof window.supabase.createClient === 'function') {
    cliente = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  } else if (!configurado) {
    console.warn('[EllaAlerta] Configura SUPABASE_URL y SUPABASE_ANON_KEY en js/supabase-client.js');
  }

  window.sb = cliente;
  window.EllaSupabase = {
    cliente: cliente,
    configurado: configurado,
    url: SUPABASE_URL
  };
})();
