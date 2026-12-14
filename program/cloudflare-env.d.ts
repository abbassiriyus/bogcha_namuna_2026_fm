declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    NAMUNA_OWNER_EMAIL?: string;
    NAMUNA_CALLS_SECRET?: string;
    BUCKET?: R2Bucket;
  }
}
