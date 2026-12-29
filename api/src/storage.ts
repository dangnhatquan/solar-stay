import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { config } from './config.js';

const s3 = new S3Client({
  endpoint: `http://${config.s3.endPoint}:${config.s3.port}`, region: 'us-east-1', forcePathStyle: true, // MinIO, not AWS
  credentials: { accessKeyId: config.s3.accessKey, secretAccessKey: config.s3.secretKey },
});
export const BUCKETS = ['rooms', 'id-cards'] as const;
export type Bucket = (typeof BUCKETS)[number];

/** Storage may still be starting when the API is: keep trying for 30 seconds. */
export async function ensureBuckets(triesLeft = 30): Promise<void> {
  try {
    for (const Bucket of BUCKETS)
      await s3.send(new HeadBucketCommand({ Bucket })).catch(e => {
        if (e.$metadata?.httpStatusCode !== 404) throw e;
        return s3.send(new CreateBucketCommand({ Bucket }));
      });
  } catch (e) {
    if (!triesLeft) throw e;
    await new Promise(r => setTimeout(r, 1000));
    return ensureBuckets(triesLeft - 1);
  }
}

/** Re-encoding drops EXIF (location) and proves the upload really is an image. */
export async function putImage(bucket: Bucket, prefix: string, image: Buffer) {
  let jpg: Buffer;
  try {
    jpg = await sharp(image).rotate().resize(2400, 2400, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
  } catch {
    throw new BadRequestException('Không đọc được ảnh này. Hãy dùng ảnh JPG hoặc PNG.');
  }
  const key = `${prefix}/${randomUUID()}.jpg`;
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: jpg, ContentType: 'image/jpeg' }));
  return key;
}

export const getImage = async (bucket: Bucket, key: string) => (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body as Readable;
