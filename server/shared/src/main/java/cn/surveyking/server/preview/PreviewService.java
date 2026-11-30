package cn.surveyking.server.preview;

/** 预览地址契约：返回 null 表示调用方应回退到原下载接口 */
public interface PreviewService {

	/** 生成 sidecar 预览地址；返回 null 表示当前不可预览 */
	String buildPreviewUrl(String fileId, String originalName, String mimeType);

	/** sidecar 是否启用；false 时调用方直接走原下载接口 */
	boolean isEnabled();

}
