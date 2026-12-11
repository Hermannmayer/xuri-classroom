package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.AiRepoAuditApplyRequest;
import cn.surveyking.server.domain.dto.AiRepoAuditRequest;







public interface AiRepoAuditService {

	/** 提交体检任务，返回 jobId */
	String audit(AiRepoAuditRequest request);

	/** 应用体检建议（只改传了值的字段）；返回 实际更新的题数。 */
	int apply(AiRepoAuditApplyRequest request);

	/** 应用体检建议并返回结构化结果 { updated, succeeded, skipped, failed, failures[] } */
	java.util.Map<String, Object> applyWithResult(AiRepoAuditApplyRequest request);

	/** 异步批量应用体检建议，返回后台任务 jobId */
	String applyAsync(AiRepoAuditApplyRequest request);

}
