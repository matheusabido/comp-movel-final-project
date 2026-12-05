const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  databaseUrl: env.DATABASE_URL || 'postgres://notas:notas@localhost:5432/notas',
  databaseSsl: env.DATABASE_SSL === 'true', // RDS: DATABASE_SSL=true
  jwtSecret: env.JWT_SECRET || 'dev-secret-troque-em-producao',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '30d',
  corsOrigins: (env.CORS_ORIGINS || 'https://localhost,http://localhost,http://localhost:5173,http://localhost:4173')
    .split(',').map((s) => s.trim()).filter(Boolean),
  s3: {
    endpoint: env.S3_ENDPOINT || undefined, // vazio = AWS S3 real
    region: env.S3_REGION || 'us-east-1',
    bucket: env.S3_BUCKET || 'notas-anexos',
    accessKeyId: env.S3_ACCESS_KEY_ID || undefined,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY || undefined,
    forcePathStyle: env.S3_FORCE_PATH_STYLE !== 'false',
  },
  maxImageBytes: Number(env.MAX_IMAGE_BYTES || 8 * 1024 * 1024),
};
