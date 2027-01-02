/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_ADMIN_WHATSAPP?: string;
  readonly VITE_HQ_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
