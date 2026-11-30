package cn.surveyking.server.preview;

import cn.surveyking.server.domain.dto.PreviewView;

/** 预览入口：由实现决定每种文件用哪种方式渲染，未实现时一律回退下载 */
public interface PreviewService {

	boolean isEnabled();

	/** 返回该文件的预览方式；文件不存在或无权限时抛异常，不要返回 null */
	PreviewView describe(String fileId);

	/** 把表格类文件（xlsx/csv）渲染成可直接放进 iframe 的 HTML；不支持返回 null */
	String renderHtml(String fileId);

}
