import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const MAX_PDFS = 3;
export const MAX_PDF_BYTES = 2 * 1024 * 1024;
export const PDF_TYPE = "application/pdf";
export const validPdfName = (name: string) => name.length <= 160 && !/[\p{Cc}\p{Cf}/\\]/u.test(name) && /.+\.pdf$/i.test(name);
export const isPdf = (data: Uint8Array) => data.length >= 5 && new TextDecoder().decode(data.subarray(0, 5)) === "%PDF-";

export function privatePdfStorage() {
  const { S3_ENDPOINT: endpoint, S3_BUCKET: Bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!endpoint || !Bucket || !accessKeyId || !secretAccessKey) throw new Error("Private PDF storage is not configured");
  const s3 = new S3Client({ endpoint, region: "auto", credentials: { accessKeyId, secretAccessKey }, requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED" });
  return {
    uploadUrl: (Key: string, size: number) => getSignedUrl(s3, new PutObjectCommand({ Bucket, Key, ContentType: PDF_TYPE, ContentLength: size }), { expiresIn: 180, signableHeaders: new Set(["content-type", "content-length"]) }),
    downloadUrl: (Key: string, name: string, inline = false) => getSignedUrl(s3, new GetObjectCommand({ Bucket, Key, ResponseContentType: inline ? PDF_TYPE : "application/octet-stream", ResponseContentDisposition: `${inline ? "inline" : "attachment"}; filename="documento.pdf"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16)}`)}`, ResponseCacheControl: "private, no-store" }), { expiresIn: 60 }),
    read: async (Key: string, size: number) => {
      const result = await s3.send(new GetObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(8000) });
      if (!result.Body || result.ContentLength !== size || size > MAX_PDF_BYTES || size < 5) {
        if (result.Body instanceof ReadableStream) await result.Body.cancel();
        else if (result.Body && "destroy" in result.Body) result.Body.destroy();
        throw new Error("Unexpected PDF size");
      }
      return result.Body.transformToByteArray();
    },
    save: (Key: string, Body: Uint8Array) => s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: PDF_TYPE }), { abortSignal: AbortSignal.timeout(8000) }),
    remove: (Key: string) => s3.send(new DeleteObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(5000) }),
  };
}
