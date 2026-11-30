package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.ProjectSessionRequest;
import cn.surveyking.server.domain.dto.ProjectSessionView;

import java.util.List;

/** 试卷场次：一次实际发放 = 名称 + 时间窗 + 发给谁；答卷归属到某个场次 */
public interface ProjectSessionService {

	/** 列出试卷的全部场次（默认场次排最前）；缺默认场次时自动补一个 */
	List<ProjectSessionView> list(String projectId);

	/** 新建场次；返回 每个场次都带一条 24 位的分发 token */
	ProjectSessionView create(ProjectSessionRequest request);

	/** 修改场次；token 与默认标记不变 */
	ProjectSessionView update(ProjectSessionRequest request);

	/** 删除场次；默认场次不允许删除 */
	void delete(String projectId, String sessionId);

	/** 取默认场次，没有就按当天日期建一个 */
	ProjectSessionView ensureDefault(String projectId);

	/** 提交答卷时解析场次：token 为空落默认场次，查不到/已关闭/不在开放时间一律抛 ValidationException */
	ProjectSessionView resolveForAnswer(String projectId, String token);

	/** 公开加载时解析场次：token 为空落默认场次，token 查不到抛 ValidationException，已关闭或超时窗照常返回供前端展示 */
	ProjectSessionView resolveForView(String projectId, String token);

}
