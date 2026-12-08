// Configuración de la plataforma.
// Sin SUPABASE_URL la app funciona en modo demo: datos en este navegador, sin login.
// Con Supabase: pegar aquí la URL del proyecto y la clave pública "anon" (Project Settings > API).
// La clave anon es pública por diseño: la seguridad la ponen las políticas RLS de backend/esquema.sql.
window.TN_CONFIG = {
  SUPABASE_URL: "https://yiecgetpzviincgfgxyo.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_-QYGtW2bo8a3J5x5lqjfxw_PgTM70F_",
  BUCKET: "obra",
  NOMBRE_APP: "TN4D",
};
