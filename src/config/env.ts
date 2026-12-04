import dotenv from 'dotenv';

dotenv.config();

export type SqlDbConfig = {
  server: string;
  port: number;
  database: string;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
};

export type AppConfig = {
  port: number;
  nodeEnv: string;
  requestTimeoutMs: number;
  serveFrontend: boolean;
  frontendDistPath: string;
  ychiDb: SqlDbConfig;
};

export function loadEnv(): AppConfig {
  return {
    port: Number(process.env.PORT || 3002),
    nodeEnv: process.env.NODE_ENV || 'development',
    requestTimeoutMs: Number(process.env.GRE_REQUEST_TIMEOUT_MS || 30000),
    serveFrontend: process.env.SERVE_FRONTEND?.toLowerCase() === 'true',
    frontendDistPath: process.env.FRONTEND_DIST_PATH || 'frontend/dist',
    ychiDb: {
      server: process.env.YCHIDB3_SQL_SERVER || '192.168.1.140',
      port: Number(process.env.YCHIDB3_SQL_PORT || 1433),
      database: process.env.YCHIDB3_SQL_DATABASE || 'YCHIDB3',
      user: process.env.YCHIDB3_SQL_USER || 'gre_app_test',
      password: process.env.YCHIDB3_SQL_PASSWORD || '',
      encrypt: process.env.YCHIDB3_SQL_ENCRYPT?.toLowerCase() === 'true',
      trustServerCertificate: process.env.YCHIDB3_SQL_TRUST_SERVER_CERTIFICATE?.toLowerCase() !== 'false'
    }
  };
}
