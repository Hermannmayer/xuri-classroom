package cn.surveyking.server.preview;

import org.springframework.stereotype.Service;

/** 未部署 sidecar 时的兜底实现：始终不可预览，调用方回退原下载接口 */
@Service
public class NoopPreviewService implements PreviewService {

	@Override
	public String buildPreviewUrl(String fileId, String originalName, String mimeType) {
		return null;
	}

	@Override
	public boolean isEnabled() {
		return false;
	}

}
