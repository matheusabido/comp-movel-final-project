import {
  S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, CreateBucketCommand,
} from '@aws-sdk/client-s3';
import { config } from './config.js';

const { s3: cfg } = config;

export const s3 = new S3Client({
  region: cfg.region,
  endpoint: cfg.endpoint,
  forcePathStyle: cfg.endpoint ? cfg.forcePathStyle : false,
  credentials: cfg.accessKeyId ? { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey } : undefined,
});

export async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: cfg.bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: cfg.bucket }));
    console.log(`[storage] bucket ${cfg.bucket} criado`);
  }
}

export async function putObject(key, body, contentType) {
  await s3.send(new PutObjectCommand({ Bucket: cfg.bucket, Key: key, Body: body, ContentType: contentType }));
}

export async function getObject(key) {
  const res = await s3.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
  return res.Body; // stream
}
