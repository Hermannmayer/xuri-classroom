// 文件上传图片处理：尺寸校验、等比缩放、透明通道压平与 JPEG/PNG 重编码辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.service.FilePolicyService;
import cn.surveyking.server.storage.StorageProperties;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Iterator;
import java.util.Locale;

import static cn.surveyking.server.core.constant.ErrorCode.FileUploadError;

@Slf4j
final class FileImageHelper {

	private static final float DEFAULT_IMAGE_QUALITY = 0.85f;

	private FileImageHelper() {
	}

	static MultipartFile sanitizeImage(MultipartFile uploadFile, String originalName,
			StorageProperties storageProperties, FilePolicyService filePolicyService) {
		try (InputStream inputStream = uploadFile.getInputStream()) {
			String ext = StringUtils.substringAfterLast(originalName, ".").toLowerCase(Locale.ROOT);
			String format = ext.equals("jpg") ? "jpeg" : ext;
			if (!Arrays.asList("jpeg", "png", "gif", "bmp", "wbmp").contains(format)) {
				throw new ErrorCodeException(FileUploadError);
			}
			assertImageDimensions(uploadFile, format, storageProperties);
			if ("gif".equals(format)) {
				return uploadFile;
			}
			long originalBytes = uploadFile.getSize();
			SystemInfo.FilePolicy.ImagePolicy imagePolicy = effectiveImagePolicy(storageProperties, filePolicyService);
			if (Boolean.FALSE.equals(imagePolicy.getEnabled()) || Boolean.TRUE.equals(imagePolicy.getKeepOriginal())) {
				return uploadFile;
			}
			int skipBelowKb = imagePolicy.getSkipBelowKb() == null ? 0 : imagePolicy.getSkipBelowKb();
			if (skipBelowKb > 0 && originalBytes < skipBelowKb * 1024L) {
				return uploadFile;
			}
			BufferedImage image = ImageIO.read(inputStream);
			if (image == null) {
				throw new ErrorCodeException(FileUploadError);
			}
			int originalWidth = image.getWidth();
			int originalHeight = image.getHeight();
			int maxImageWidth = imagePolicy.getMaxWidth() != null && imagePolicy.getMaxWidth() > 0
					? imagePolicy.getMaxWidth()
					: storageProperties.getMaxImageWidth();
			if (maxImageWidth > 0 && originalWidth > maxImageWidth) {
				image = scaleToWidth(image, maxImageWidth);
			}
			String targetFormat = "jpeg".equals(format) ? "jpeg" : "png";
			ByteArrayOutputStream output = new ByteArrayOutputStream();
			if (!writeImage(image, targetFormat, output, storageProperties, filePolicyService)) {
				throw new ErrorCodeException(FileUploadError);
			}
			byte[] compressed = output.toByteArray();
			if ("jpeg".equals(format) && image.getWidth() == originalWidth && compressed.length >= originalBytes) {
				return uploadFile;
			}
			String outContentType = "jpeg".equals(targetFormat) ? "image/jpeg" : "image/png";
			log.debug("图片压缩：{} {}x{}/{} → {}x{}/{}", originalName, originalWidth, originalHeight, originalBytes,
					image.getWidth(), image.getHeight(), compressed.length);
			return new FileByteArrayMultipartFile(uploadFile.getName(), originalName, outContentType, compressed);
		}
		catch (IOException e) {
			throw new ErrorCodeException(FileUploadError);
		}
	}

	static BufferedImage scaleToWidth(BufferedImage source, int targetWidth) {
		int sourceWidth = source.getWidth();
		int sourceHeight = source.getHeight();
		int targetHeight = Math.max(1, (int) Math.round(sourceHeight * (double) targetWidth / sourceWidth));
		int imageType = source.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
		BufferedImage scaled = new BufferedImage(targetWidth, targetHeight, imageType);
		Graphics2D graphics = scaled.createGraphics();
		try {
			graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
			graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
			graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
			graphics.drawImage(source, 0, 0, targetWidth, targetHeight, null);
		}
		finally {
			graphics.dispose();
		}
		return scaled;
	}

	static boolean writeImage(BufferedImage image, String format, ByteArrayOutputStream output,
			StorageProperties storageProperties, FilePolicyService filePolicyService) {
		if (!"jpeg".equals(format)) {
			try {
				return ImageIO.write(image, format, output);
			}
			catch (IOException e) {
				throw new ErrorCodeException(FileUploadError);
			}
		}
		BufferedImage opaque = image.getColorModel().hasAlpha() ? flattenAlpha(image) : image;
		ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
		ImageWriteParam param = writer.getDefaultWriteParam();
		if (param.canWriteCompressed()) {
			param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
			param.setCompressionQuality(imageQuality(storageProperties, filePolicyService));
		}
		try (ImageOutputStream imageOutput = ImageIO.createImageOutputStream(output)) {
			writer.setOutput(imageOutput);
			writer.write(null, new IIOImage(opaque, null, null), param);
			return true;
		}
		catch (IOException e) {
			throw new ErrorCodeException(FileUploadError);
		}
		finally {
			writer.dispose();
		}
	}

	static BufferedImage flattenAlpha(BufferedImage source) {
		BufferedImage flattened = new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_RGB);
		Graphics2D graphics = flattened.createGraphics();
		try {
			graphics.setColor(Color.WHITE);
			graphics.fillRect(0, 0, source.getWidth(), source.getHeight());
			graphics.drawImage(source, 0, 0, null);
		}
		finally {
			graphics.dispose();
		}
		return flattened;
	}

	static SystemInfo.FilePolicy.ImagePolicy effectiveImagePolicy(StorageProperties storageProperties,
			FilePolicyService filePolicyService) {
		try {
			SystemInfo.FilePolicy policy = filePolicyService.getPolicy();
			if (policy != null && policy.getImagePolicy() != null) {
				return policy.getImagePolicy();
			}
		}
		catch (RuntimeException ex) {
			log.debug("读取图片处理策略失败，沿用默认配置", ex);
		}
		SystemInfo.FilePolicy.ImagePolicy fallback = new SystemInfo.FilePolicy.ImagePolicy();
		fallback.setEnabled(true);
		fallback.setMaxWidth(storageProperties.getMaxImageWidth() > 0 ? storageProperties.getMaxImageWidth() : 1920);
		fallback.setQuality((double) DEFAULT_IMAGE_QUALITY);
		fallback.setSkipBelowKb(0);
		fallback.setKeepOriginal(false);
		return fallback;
	}

	static float imageQuality(StorageProperties storageProperties, FilePolicyService filePolicyService) {
		SystemInfo.FilePolicy.ImagePolicy imagePolicy = effectiveImagePolicy(storageProperties, filePolicyService);
		if (imagePolicy.getQuality() != null && imagePolicy.getQuality() > 0 && imagePolicy.getQuality() <= 1.0) {
			return imagePolicy.getQuality().floatValue();
		}
		float quality = storageProperties.getImageQuality();
		return quality > 0f && quality <= 1f ? quality : DEFAULT_IMAGE_QUALITY;
	}

	static void assertImageDimensions(MultipartFile uploadFile, String expectedFormat,
			StorageProperties storageProperties) {
		try (InputStream inputStream = uploadFile.getInputStream();
				ImageInputStream imageInputStream = ImageIO.createImageInputStream(inputStream)) {
			if (imageInputStream == null) {
				throw new ErrorCodeException(FileUploadError);
			}
			Iterator<ImageReader> readers = ImageIO.getImageReaders(imageInputStream);
			if (!readers.hasNext()) {
				throw new ErrorCodeException(FileUploadError);
			}
			ImageReader reader = readers.next();
			try {
				if (expectedFormat != null && !reader.getFormatName().equalsIgnoreCase(expectedFormat)) {
					throw new ErrorCodeException(FileUploadError);
				}
				reader.setInput(imageInputStream, true, true);
				int width = reader.getWidth(0);
				int height = reader.getHeight(0);
				if (width <= 0 || height <= 0) {
					throw new ErrorCodeException(FileUploadError);
				}
				long pixels = Math.multiplyExact((long) width, (long) height);
				if (pixels <= 0 || pixels > storageProperties.getMaxImagePixels()) {
					throw new ErrorCodeException(FileUploadError);
				}
			}
			finally {
				reader.dispose();
			}
		}
		catch (ArithmeticException | IOException e) {
			throw new ErrorCodeException(FileUploadError);
		}
	}

}
