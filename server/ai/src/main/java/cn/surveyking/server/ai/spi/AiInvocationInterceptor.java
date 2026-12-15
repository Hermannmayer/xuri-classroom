// 定义 AI 端点调用前的可选拦截/降级扩展点 SPI，开源版默认透传至真实模型服务。
package cn.surveyking.server.ai.spi;

import cn.surveyking.server.ai.domain.AiChatReply;
import cn.surveyking.server.ai.domain.AiChatRequest;
import cn.surveyking.server.ai.domain.AiStatusView;
import cn.surveyking.server.domain.dto.AiGradeBatchRequest;
import cn.surveyking.server.domain.dto.AiGradeSuggestRequest;
import cn.surveyking.server.domain.dto.AiGradeSuggestView;
import cn.surveyking.server.domain.dto.AiNoticeDraftRequest;
import cn.surveyking.server.domain.dto.AiNoticeDraftView;
import cn.surveyking.server.domain.dto.AiPaperApplyRequest;
import cn.surveyking.server.domain.dto.AiPaperApplyView;
import cn.surveyking.server.domain.dto.AiQuestionRewriteRequest;
import cn.surveyking.server.domain.dto.AiQuestionRewriteView;
import cn.surveyking.server.domain.dto.AiReportSummaryRequest;
import cn.surveyking.server.domain.dto.AiReportSummaryView;

import java.util.Map;

/** 在调用真实大模型前允许外部扩展接管响应。 */
public interface AiInvocationInterceptor {

	default boolean isActive() {
		return false;
	}

	default AiPaperApplyView interceptPaperApply(AiPaperApplyRequest request) {
		return null;
	}

	default AiNoticeDraftView interceptNoticeDraft(AiNoticeDraftRequest request) {
		return null;
	}

	default AiQuestionRewriteView interceptQuestionRewrite(AiQuestionRewriteRequest request) {
		return null;
	}

	default AiGradeSuggestView interceptGradeSuggest(AiGradeSuggestRequest request) {
		return null;
	}

	default AiReportSummaryView interceptReportSummary(AiReportSummaryRequest request) {
		return null;
	}

	default AiChatReply interceptChat(AiChatRequest request) {
		return null;
	}

	default AiStatusView interceptStatus() {
		return null;
	}

	default Map<String, Object> interceptGradeBatch(AiGradeBatchRequest request) {
		return null;
	}

	default Map<String, Object> interceptGradeUndo(String token) {
		return null;
	}

}
