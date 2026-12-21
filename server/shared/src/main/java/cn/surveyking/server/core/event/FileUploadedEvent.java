// 文件上传完成事件，供扩展模块监听并执行异步媒体处理。
package cn.surveyking.server.core.event;

import lombok.Getter;
import org.springframework.context.ApplicationEvent;

import java.util.Collections;
import java.util.Map;

@Getter
public class FileUploadedEvent extends ApplicationEvent {

	private final String fileId;

	private final String originalName;

	private final String mimeType;

	private final Long fileSize;

	private final String storagePlatform;

	private final String filePath;

	private final String origin;

	private final String createBy;

	private final Map<String, Object> options;

	public FileUploadedEvent(Object source, String fileId, String originalName, String mimeType, Long fileSize,
			String storagePlatform, String filePath, String origin, String createBy, Map<String, Object> options) {
		super(source);
		this.fileId = fileId;
		this.originalName = originalName;
		this.mimeType = mimeType;
		this.fileSize = fileSize;
		this.storagePlatform = storagePlatform;
		this.filePath = filePath;
		this.origin = origin;
		this.createBy = createBy;
		this.options = options == null ? Collections.emptyMap() : Collections.unmodifiableMap(options);
	}

}
