package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.FileIngestResult;

/** 把存储平台里已有的对象登记成 t_file 行：按 (platform, path) 幂等，重复扫描不会产生重复行 */
public interface FileIngestService {

	FileIngestResult ingest(String platform, String prefix);

	/** 当默认存储为可列举的对象存储时，在后台无感增量挂载新对象到文件库 */
	default void syncRemoteIfNeeded(boolean force) {
	}

}
