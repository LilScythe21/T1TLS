import type { StoredError } from "@scripts/recovery";

declare global {
  interface Window {
    __T1TLS_ERROR?: StoredError;
    __t1tlsRecovery?: boolean;
  }
}

export {};
