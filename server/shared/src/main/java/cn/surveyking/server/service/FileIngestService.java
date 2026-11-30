package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.FileIngestResult;

/** 把存储平台里已有的对象登记成 t_file 行：按 (platform, path) 幂等，重复扫描不会产生重复行 */
public interface FileIngestService {

	FileIngestResult ingest(String platform, String prefix);

}
