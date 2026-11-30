package cn.surveyking.server.preview;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.ArrayList;
import java.util.List;

/** 预览 sidecar 的连接配置：enabled 为 false 时整体退回原下载接口 */
@Data
@ConfigurationProperties("file-preview")
public class PreviewProperties {

	private boolean enabled = false;

	private String sidecarBaseUrl;

	/** 与 sidecar 约定的共享密钥，用于 HMAC 校验 */
	private String sharedSecret;

	/** 允许 sidecar 访问的路径白名单，为空表示不限制 */
	private List<String> urlWhitelist = new ArrayList<>();

	private long maxFileSizeMb = 200;

}
