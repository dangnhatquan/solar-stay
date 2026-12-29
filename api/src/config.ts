const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Thiếu biến môi trường ${k}`);
  return v;
};

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: need('DATABASE_URL'),
  redisUrl: need('REDIS_URL'),
  s3: {
    endPoint: need('S3_ENDPOINT'),
    port: Number(process.env.S3_PORT ?? 9000),
    accessKey: need('S3_ACCESS_KEY'),
    secretKey: need('S3_SECRET_KEY'),
  },
  cleaningMs: Number(process.env.CLEANING_MINUTES ?? 60) * 60_000,
};
