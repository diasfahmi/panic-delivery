// Runtime config. This committed copy is intentionally EMPTY so the game runs offline
// (e.g. straight from file://). `npm run build` writes a filled-in copy into dist/js/config.js
// from the SUPABASE_URL / SUPABASE_ANON_KEY environment variables. Never put secrets here.
// (Tests may pre-set window.PD_CONFIG to point at a mock server.)
window.PD_CONFIG = window.PD_CONFIG || { supabaseUrl: '', supabaseAnonKey: '' };
