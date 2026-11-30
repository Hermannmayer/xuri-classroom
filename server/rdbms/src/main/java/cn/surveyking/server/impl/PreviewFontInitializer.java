package cn.surveyking.server.impl;

import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.awt.Font;
import java.awt.GraphicsEnvironment;
import java.io.InputStream;

/** 启动时把仓库内置的中文字体注册进 AWT：运行时镜像只有 DejaVu，不注册的话幻灯片/图片里的中文会画成空白 */
@Component
@Slf4j
public class PreviewFontInitializer {

	private static final String FONT_RESOURCE = "/fonts/answer-pdf.ttf";

	@PostConstruct
void registerPreviewFont() {
		try (InputStream stream = PreviewFontInitializer.class.getResourceAsStream(FONT_RESOURCE)) {
			if (stream == null) {
				log.warn("[font] 内置中文字体缺失：{}，幻灯片中文可能显示为空白", FONT_RESOURCE);
				return;
			}
			Font font = Font.createFont(Font.TRUETYPE_FONT, stream);
			GraphicsEnvironment.getLocalGraphicsEnvironment().registerFont(font);
			log.info("[font] 已注册预览字体 {}（family={}），CJK 可用={}", FONT_RESOURCE, font.getFamily(),
					canDisplayChinese());
		}
		catch (Exception e) {
			log.warn("[font] 注册预览字体失败，幻灯片中文可能显示为空白：{}", e.getMessage());
		}
	}

	private boolean canDisplayChinese() {
		for (Font font : GraphicsEnvironment.getLocalGraphicsEnvironment().getAllFonts()) {
			if (font.canDisplay('中')) {
				return true;
			}
		}
		return false;
	}

}
