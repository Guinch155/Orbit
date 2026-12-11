/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_COINGECKO_API_KEY?: string;
  readonly VITE_ORBIT_BUILD?: string;
  readonly VITE_ORBIT_VERSION?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
