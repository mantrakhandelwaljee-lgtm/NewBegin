import sharp from "sharp";
import { ApiError, badRequest } from "./errors";

const MAX_BYTES = 900_000;

// undefined leaves an attachment alone; null removes it.
export async function cleanPhoto(value: unknown): Promise<Buffer | null | undefined> {
  if (value === undefined || value === null) return value;
  if (typeof value !== "string") throw badRequest("Choose a JPEG, PNG or WebP image");
  if (value.length > 4 * Math.ceil(MAX_BYTES / 3)) throw new ApiError(413, "This image is too large");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) {
    throw badRequest("Choose a JPEG, PNG or WebP image");
  }
  const bytes = Buffer.from(value, "base64");
  if (bytes.length > MAX_BYTES) throw new ApiError(413, "This image is too large");
  // Check the raster signature before handing untrusted content to a decoder.
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (!jpeg && !png && !webp) throw badRequest("Choose a JPEG, PNG or WebP image");
  try {
    // Normalize the output format, strip metadata, and bound decoded pixels and storage.
    const image = await sharp(bytes, { limitInputPixels: 4_000_000 }).rotate()
      .resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 78 }).toBuffer();
    if (image.length > MAX_BYTES) throw new Error("Image too large");
    return image;
  } catch {
    throw badRequest("Could not read this image. Try a smaller JPEG, PNG or WebP");
  }
}
