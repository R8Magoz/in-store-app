import { v2 as cloudinary } from 'cloudinary';
import { config } from '../config.js';

let configured = false;

function ensureConfigured() {
  if (configured) return true;
  if (!config.cloudinaryUrl) return false;
  // CLOUDINARY_URL is read automatically when set; keep explicit for clarity.
  cloudinary.config({ url: config.cloudinaryUrl });
  configured = true;
  return true;
}

/**
 * Upload a product photo buffer to Cloudinary folder solana-stock/products.
 * Delivery limited to max width 800px via transformation in the stored URL.
 * @returns {Promise<{ url: string, publicId: string }>}
 */
export async function uploadProductPhoto(buffer, filename = 'photo') {
  if (!ensureConfigured()) {
    const err = new Error('CLOUDINARY_URL no está configurado');
    err.status = 503;
    throw err;
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'solana-stock/products',
        resource_type: 'image',
        transformation: [{ width: 800, crop: 'limit' }],
      },
      (err, result) => {
        if (err) return reject(err);
        resolve({
          url: result.secure_url || result.url,
          publicId: result.public_id,
        });
      },
    );
    stream.end(buffer);
  });
}
