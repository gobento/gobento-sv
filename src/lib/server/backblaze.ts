// src/lib/server/backblaze.ts
import {
	BACKBLAZE_KEY_ID,
	BACKBLAZE_APPLICATION_KEY,
	BACKBLAZE_BUCKET_NAME,
	BACKBLAZE_REGION,
	BACKBLAZE_ENDPOINT
} from '$app/env/private';
import { isOfflineMode } from './mock';
import { mockFileUrl, putMockFile } from './mock/storage';

const s3Client = new Bun.S3Client({
	endpoint: BACKBLAZE_ENDPOINT,
	region: BACKBLAZE_REGION,
	accessKeyId: BACKBLAZE_KEY_ID,
	secretAccessKey: BACKBLAZE_APPLICATION_KEY,
	bucket: BACKBLAZE_BUCKET_NAME
});

export interface UploadResult {
	success: boolean;
	key: string;
	error?: string;
}

export interface ImageDimensions {
	width: number;
	height: number;
	// Bun.Image supports fitting within the box or stretching to it; cover/contain are not
	// available, so callers use 'inside' and let CSS object-cover crop the display.
	fit?: 'fill' | 'inside';
	quality?: number; // JPEG quality (1-100)
}

// Predefined image sizes
export const IMAGE_SIZES = {
	logo: { width: 96, height: 96, fit: 'inside' as const, quality: 90 },
	locationImage: { width: 420, height: 256, fit: 'inside' as const, quality: 85 },
	offerImage: { width: 800, height: 480, fit: 'inside' as const, quality: 82 }
} as const;

/**
 * Resize and optimize an image with Bun.Image
 * @param buffer - Original image buffer
 * @param dimensions - Target dimensions and options
 * @returns Processed image buffer and its content type
 */
async function processImage(
	buffer: Buffer,
	dimensions: ImageDimensions
): Promise<{ buffer: Buffer; contentType: string }> {
	const { width, height, fit = 'inside', quality = 85 } = dimensions;
	const { format } = await new Bun.Image(buffer, { maxPixels: 24_000_000 }).metadata();
	const resized = new Bun.Image(buffer, { maxPixels: 24_000_000 }).resize(width, height, {
		fit
	});
	const isPng = format === 'png';
	const encoded = isPng
		? resized.png({ compressionLevel: 9 })
		: resized.jpeg({ quality, progressive: true });
	return {
		buffer: await encoded.buffer(),
		contentType: isPng ? 'image/png' : 'image/jpeg'
	};
}

/**
 * Upload a file buffer to Backblaze B2
 * @param buffer - File buffer to upload
 * @param fileName - Original filename (for reference)
 * @param contentType - MIME type of the file
 * @param dimensions - Optional image dimensions for resizing
 * @returns Upload result with storage key
 */
export async function uploadFile(
	buffer: Buffer,
	fileName: string,
	contentType: string,
	dimensions?: ImageDimensions
): Promise<UploadResult> {
	try {
		let processedBuffer = buffer;
		let finalContentType = contentType;

		// Process image if dimensions provided and file is an image
		if (dimensions && contentType.startsWith('image/')) {
			try {
				const processed = await processImage(buffer, dimensions);
				processedBuffer = processed.buffer;
				finalContentType = processed.contentType;
			} catch (error) {
				console.error('Image processing failed, using original:', error);
				// Continue with original buffer if processing fails
			}
		}

		// Generate unique key with file extension
		const extension = fileName.split('.').pop() || '';
		const uniqueKey = `${crypto.randomUUID()}.${extension}`;

		if (isOfflineMode()) {
			putMockFile(uniqueKey, { body: processedBuffer, contentType: finalContentType });
			return { success: true, key: uniqueKey };
		}

		await s3Client.write(uniqueKey, processedBuffer, { type: finalContentType });

		return {
			success: true,
			key: uniqueKey
		};
	} catch (error) {
		console.error('Upload failed:', error);
		return {
			success: false,
			key: '',
			error: error instanceof Error ? error.message : 'Unknown error'
		};
	}
}

/**
 * Upload a file directly from FormData with optional resizing
 * @param file - File from form input
 * @param dimensions - Optional image dimensions for resizing
 * @returns Upload result with storage key
 */
export async function uploadFileFromForm(
	file: File,
	dimensions?: ImageDimensions
): Promise<UploadResult> {
	if (!file || file.size === 0) {
		return {
			success: false,
			key: '',
			error: 'No file provided or file is empty'
		};
	}

	// Validate file size (5MB limit for original)
	const maxSize = 5 * 1024 * 1024;
	if (file.size > maxSize) {
		return {
			success: false,
			key: '',
			error: 'File size exceeds 5MB limit'
		};
	}

	// Validate image type if dimensions provided
	if (dimensions && !file.type.startsWith('image/')) {
		return {
			success: false,
			key: '',
			error: 'File must be an image for resizing'
		};
	}

	// Convert to buffer
	const buffer = Buffer.from(await file.arrayBuffer());

	return uploadFile(buffer, file.name, file.type, dimensions);
}

/**
 * Upload image with predefined size preset
 * @param file - File from form input
 * @param sizePreset - Predefined size from IMAGE_SIZES
 * @returns Upload result with storage key
 */
export async function uploadImageWithPreset(
	file: File,
	sizePreset: keyof typeof IMAGE_SIZES
): Promise<UploadResult> {
	const dimensions = IMAGE_SIZES[sizePreset];
	return uploadFileFromForm(file, dimensions);
}

export async function getPresignedUploadUrl(key: string, contentType: string): Promise<string> {
	return s3Client.file(key, { type: contentType }).presign({
		method: 'PUT',
		expiresIn: 3600,
		type: contentType
	});
}

/**
 * Get signed download URL with extended expiration for caching
 * @param key - File key in B2
 * @param expiresIn - Expiration time in seconds (default: 7 days for better caching)
 * @returns Signed URL
 */
export async function getSignedDownloadUrl(
	key: string,
	expiresIn: number = 604800 // 7 days
): Promise<string> {
	if (isOfflineMode()) return mockFileUrl(key);

	return s3Client.file(key).presign({ expiresIn });
}

/**
 * Get signed download URL with short expiration (for sensitive content)
 * @param key - File key in B2
 * @returns Signed URL with 1 hour expiration
 */
export async function getSignedDownloadUrlShort(key: string): Promise<string> {
	if (isOfflineMode()) return mockFileUrl(key);

	return s3Client.file(key).presign({ expiresIn: 3600 });
}
