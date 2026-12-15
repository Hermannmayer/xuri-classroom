package cn.surveyking.server.impl;

import lombok.extern.slf4j.Slf4j;
import org.apache.poi.sl.usermodel.Slide;
import org.apache.poi.sl.usermodel.SlideShow;
import org.apache.poi.sl.usermodel.SlideShowFactory;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 幻灯片预览的服务端渲染：用 poi 把每页 ppt/pptx 用 Java2D 画成 png，html 里一页一个 img，不依赖容器或外部服务 */
@Component
@Slf4j
public class SlideHtmlRenderer {

	private static final int MAX_SLIDES = 100;

	private static final double ZOOM = 1.5;

	private static final int MAX_WIDTH = 1600;

	private static final int MAX_HEIGHT = 1600;

	private static final String PAGE_STYLE = "body{margin:0;padding:8px;background:#f6f8fa;"
			+ "font:13px/1.5 -apple-system,'Segoe UI',sans-serif;color:#1f2328}"
			+ "img{display:block;width:100%;height:auto;margin:0 0 10px;background:#fff;"
			+ "box-shadow:0 1px 3px rgba(0,0,0,.12)}"
			+ ".note{margin:8px 0 0;color:#57606a;font-size:12px}";

	/** 生成自包含 html：仅读取页数并输出按页懒加载的 img 标签，不预先渲染整套 PNG */
	public String renderHtml(String fileName, InputStream stream, String imageBaseUrl) {
		int totalSlides;
		try (SlideShow<?, ?> show = SlideShowFactory.create(stream)) {
			totalSlides = show.getSlides().size();
		}
		catch (IOException | RuntimeException e) {
			log.warn("幻灯片预览解析失败 fileName={}", fileName, e);
			return message("幻灯片解析失败，请下载后查看");
		}
		if (totalSlides <= 0) {
			return message("该幻灯片没有可渲染的页面，请下载后查看");
		}
		int limit = Math.min(totalSlides, MAX_SLIDES);
		StringBuilder body = new StringBuilder();
		for (int number = 1; number <= limit; number++) {
			body.append("<img src=\"").append(imageBaseUrl).append(number)
					.append("\" loading=\"lazy\" decoding=\"async\" alt=\"第 ")
					.append(number).append(" 页\">");
		}
		if (totalSlides > MAX_SLIDES) {
			appendNote(body, List.of("共 " + totalSlides + " 页，只显示前 " + MAX_SLIDES + " 页"));
		}
		return document("幻灯片预览", body.toString());
	}

	/** 按页返回 png 字节：页序与文档一致，渲染失败的页直接跳过 */
	public List<byte[]> renderSlides(InputStream stream) throws IOException {
		return renderPages(stream).pages().stream().map(Page::png).toList();
	}

	/** 取从 1 开始的第 pageNumber 页 png；页码越界、文件无法解析或该页渲染失败都返回 null */
	public byte[] renderSlide(InputStream stream, int pageNumber) {
		Map<Integer, byte[]> rendered = renderSlideRange(stream, pageNumber, 1);
		return rendered.get(pageNumber);
	}

	/** 一次解析渲染连续多页 png，避免浏览器并发请求多页时重复把整份 PPT 加载进内存 */
	public Map<Integer, byte[]> renderSlideRange(InputStream stream, int startPage, int count) {
		if (startPage < 1 || count < 1) {
			return Collections.emptyMap();
		}
		Map<Integer, byte[]> result = new LinkedHashMap<>();
		try (SlideShow<?, ?> show = SlideShowFactory.create(stream)) {
			List<? extends Slide<?, ?>> slides = show.getSlides();
			int limit = Math.min(slides.size(), MAX_SLIDES);
			if (startPage > limit) {
				return result;
			}
			Dimension pageSize = show.getPageSize();
			int endPage = Math.min(limit, startPage + count - 1);
			for (int pageNumber = startPage; pageNumber <= endPage; pageNumber++) {
				try {
					result.put(pageNumber, renderPage(slides.get(pageNumber - 1), pageSize));
				}
				catch (IOException | RuntimeException e) {
					log.warn("幻灯片第 {} 页渲染失败", pageNumber, e);
				}
			}
		}
		catch (IOException | RuntimeException e) {
			log.warn("幻灯片从第 {} 页起渲染失败", startPage, e);
		}
		return result;
	}

	private Rendered renderPages(InputStream stream) throws IOException {
		List<Page> pages = new ArrayList<>();
		List<String> notes = new ArrayList<>();
		try (SlideShow<?, ?> show = SlideShowFactory.create(stream)) {
			List<? extends Slide<?, ?>> slides = show.getSlides();
			Dimension pageSize = show.getPageSize();
			int limit = Math.min(slides.size(), MAX_SLIDES);
			for (int index = 0; index < limit; index++) {
				int number = index + 1;
				try {
					pages.add(new Page(number, renderPage(slides.get(index), pageSize)));
				}
				catch (IOException | RuntimeException e) {
					log.warn("幻灯片第 {} 页渲染失败", number, e);
					notes.add("第 " + number + " 页渲染失败，已跳过");
				}
			}
			if (slides.size() > MAX_SLIDES) {
				notes.add("共 " + slides.size() + " 页，只显示前 " + MAX_SLIDES + " 页");
			}
		}
		return new Rendered(pages, notes);
	}

	private byte[] renderPage(Slide<?, ?> slide, Dimension pageSize) throws IOException {
		double scale = scaleOf(pageSize);
		int width = Math.max(1, (int) Math.round(pageSize.width * scale));
		int height = Math.max(1, (int) Math.round(pageSize.height * scale));
		BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
		Graphics2D graphics = image.createGraphics();
		try {
			graphics.setColor(Color.WHITE);
			graphics.fillRect(0, 0, width, height);
			graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
			graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
			graphics.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
			graphics.scale(scale, scale);
			slide.draw(graphics);
		}
		finally {
			graphics.dispose();
		}
		ByteArrayOutputStream output = new ByteArrayOutputStream();
		if (!ImageIO.write(image, "png", output)) {
			throw new IOException("当前运行环境不支持 PNG 编码");
		}
		return output.toByteArray();
	}

	/** 按 1.5 倍出图，宽高超过上限时等比缩到上限，避免超大幻灯片生成过大的图片 */
	private double scaleOf(Dimension pageSize) {
		double scale = ZOOM;
		if (pageSize.width > 0) {
			scale = Math.min(scale, (double) MAX_WIDTH / pageSize.width);
		}
		if (pageSize.height > 0) {
			scale = Math.min(scale, (double) MAX_HEIGHT / pageSize.height);
		}
		return scale;
	}

	private void appendNote(StringBuilder body, List<String> notes) {
		if (notes.isEmpty()) {
			return;
		}
		body.append("<p class=\"note\">").append(String.join("；", notes)).append("</p>");
	}

	private String message(String text) {
		return document("幻灯片预览", "<p class=\"note\">" + text + "</p>");
	}

	private String document(String title, String body) {
		return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>" + title + "</title><style>"
				+ PAGE_STYLE + "</style></head><body>" + body + "</body></html>";
	}

	private record Page(int number, byte[] png) {
	}

	private record Rendered(List<Page> pages, List<String> notes) {
	}

}
