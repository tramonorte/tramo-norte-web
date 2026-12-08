// Configuración de la plataforma.
// Sin SUPABASE_URL la app funciona en modo demo: datos en este navegador, sin login.
// Con Supabase: pegar aquí la URL del proyecto y la clave pública "anon" (Project Settings > API).
// La clave anon es pública por diseño: la seguridad la ponen las políticas RLS de backend/esquema.sql.
// Con ?demo en la dirección (la demo incrustada en la subpágina TN4D) se usa el modo demo local.
const TN_DEMO = /[?&]demo\b/.test(location.search);
window.TN_CONFIG = {
  SUPABASE_URL: TN_DEMO ? "" : "https://yiecgetpzviincgfgxyo.supabase.co",
  SUPABASE_ANON_KEY: TN_DEMO ? "" : "sb_publishable_-QYGtW2bo8a3J5x5lqjfxw_PgTM70F_",
  BUCKET: "obra",
  NOMBRE_APP: "TN4D",
};
