package cn.surveyking.server.demo;

import cn.surveyking.server.ai.domain.AiChatReply;
import cn.surveyking.server.ai.domain.AiChatRequest;
import cn.surveyking.server.ai.domain.AiStatusView;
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
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.service.SystemService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.List;

/**
 * 演示环境 AI 模拟沙盒：在 xuri.demo.enabled=true 且未配置真实模型 Key 时返回高质量职培示例输出。
 */
@Service
@RequiredArgsConstructor
public class DemoAiMockService {

	private final SystemService systemService;

	@Value("${xuri.demo.enabled:false}")
	private boolean demoMode;

	public boolean isMockActive() {
		if (!demoMode) {
			return false;
		}
		SystemInfo.AiSetting aiSetting = systemService.getSystemAiSetting();
		if (aiSetting == null) {
			return true;
		}
		return !StringUtils.hasText(aiSetting.getApiKey()) && !StringUtils.hasText(aiSetting.getToken());
	}

	public AiStatusView mockStatus() {
		AiStatusView view = new AiStatusView();
		view.setEnabled(true);
		view.setReady(true);
		view.setModel("demo-sandbox");
		view.setSupportsImage(false);
		view.setReason("演示模拟模式");
		return view;
	}

	public AiPaperApplyView mockPaperApply(AiPaperApplyRequest request) {
		simulateLatency(600L);
		int added = request != null && request.getQuestions() != null ? request.getQuestions().size() : 0;
		AiPaperApplyView view = new AiPaperApplyView();
		view.setProjectId(request == null ? null : request.getProjectId());
		view.setAdded(added);
		view.setTotal(Math.max(added, 10));
		view.setMocked(true);
		return view;
	}

	public AiNoticeDraftView mockNoticeDraft(AiNoticeDraftRequest request) {
		simulateLatency(700L);
		String points = request != null && StringUtils.hasText(request.getPoints()) ? request.getPoints().trim()
				: "保育师阶段考核安排";
		String subject = request != null && StringUtils.hasText(request.getSubject()) ? request.getSubject().trim()
				: "关于开展保育师技能阶段测评的通知";
		AiNoticeDraftView view = new AiNoticeDraftView();
		view.setTitle(subject);
		view.setContent("各位学员：\n\n为巩固近期课程所学重点，结合「" + points
				+ "」安排，班级将于本周五 19:00 开启阶段在线测评。\n\n"
				+ "一、测评要求\n1. 请提前 10 分钟登录系统确认账号与网络状态；\n2. 测评限时 45 分钟，交卷后可查看客观题解析并将错题纳入个人错题本；\n3. 实操案例主观题将由讲师复核打分。\n\n"
				+ "二、温馨提示\n请按排课表进度完成考前复习，如有请假或特殊情况请提前联系班主任。");
		view.setAudience(request == null ? null : request.getAudience());
		view.setClassIds(request == null ? null : request.getClassIds());
		view.setTip("演示模拟生成：正式部署接入大模型后可按班级上下文与语气偏好实时改写");
		view.setMocked(true);
		return view;
	}

	public AiQuestionRewriteView mockQuestionRewrite(AiQuestionRewriteRequest request) {
		simulateLatency(700L);
		String origin = request != null && StringUtils.hasText(request.getTitle()) ? request.getTitle().trim()
				: "婴幼儿午睡期间发生呛咳时，保育员第一时间应如何处置？";
		AiQuestionRewriteView view = new AiQuestionRewriteView();
		List<AiQuestionRewriteView.Suggestion> list = new ArrayList<>();

		AiQuestionRewriteView.Suggestion s1 = new AiQuestionRewriteView.Suggestion();
		s1.setText("【情景清晰版】" + origin + "（请结合托育机构急救流程选择最优先操作）");
		s1.setReason("补充作答限定条件，减少学员对「第一步」的歧义理解");
		list.add(s1);

		AiQuestionRewriteView.Suggestion s2 = new AiQuestionRewriteView.Suggestion();
		s2.setText("在日常照护场景中，针对「" + origin + "」以下处置顺序最符合规范的是？");
		s2.setReason("题干更客观中性，避免隐含提示正确答案");
		list.add(s2);

		AiQuestionRewriteView.Suggestion s3 = new AiQuestionRewriteView.Suggestion();
		s3.setText("保育员在照护巡视时遇到上述突发情况，首要处置措施是？");
		s3.setReason("精简冗余描述，适合移动端快节奏随堂测验阅读");
		list.add(s3);

		view.setSuggestions(list);
		view.setMocked(true);
		return view;
	}

	public AiGradeSuggestView mockGradeSuggest(AiGradeSuggestRequest request) {
		simulateLatency(750L);
		AiGradeSuggestView view = new AiGradeSuggestView();
		view.setScore(8.5);
		view.setConfidence(0.88);
		List<AiGradeSuggestView.Point> points = new ArrayList<>();

		AiGradeSuggestView.Point p1 = new AiGradeSuggestView.Point();
		p1.setPoint("明确指出先评估气道与生命体征，避免盲目拍背或喂水");
		p1.setHit(true);
		points.add(p1);

		AiGradeSuggestView.Point p2 = new AiGradeSuggestView.Point();
		p2.setPoint("完整描述海姆立克/背部叩击等规范应急操作步骤");
		p2.setHit(true);
		points.add(p2);

		AiGradeSuggestView.Point p3 = new AiGradeSuggestView.Point();
		p3.setPoint("补充事后记录、通知保健医与家长沟通闭环");
		p3.setHit(false);
		points.add(p3);

		view.setPoints(points);
		view.setReason("作答覆盖了核心急救流程与安全禁忌，逻辑清晰；若补充家园沟通与异常留观记录可得满分。");
		view.setMocked(true);
		return view;
	}

	public AiReportSummaryView mockReportSummary(AiReportSummaryRequest request) {
		simulateLatency(800L);
		AiReportSummaryView view = new AiReportSummaryView();
		view.setText("【本次考情综合诊断】\n"
				+ "1. 整体表现：班级整体及格率稳定，基础概念类客观题掌握较好，平均用时处于合理区间。\n"
				+ "2. 薄弱知识点：婴幼儿突发应急处置顺序、消毒液配比换算两类实操应用题失分集中。\n"
				+ "3. 教学改进建议：建议讲师在下次实训课前用 15 分钟复盘高频错题，并引导学员通过「错题本专项练习」完成二次巩固。");
		view.setMocked(true);
		return view;
	}

	public AiChatReply mockChat(AiChatRequest request) {
		simulateLatency(700L);
		String lastQuestion = "";
		if (request != null && request.getMessages() != null && !request.getMessages().isEmpty()) {
			var last = request.getMessages().get(request.getMessages().size() - 1);
			if (last != null && StringUtils.hasText(last.getContent())) {
				lastQuestion = last.getContent().trim();
			}
		}
		AiChatReply reply = new AiChatReply();
		reply.setModel("demo-sandbox");
		reply.setPromptTokens(128);
		reply.setCompletionTokens(196);
		reply.setTotalTokens(324);
		reply.setCostMs(700L);
		reply.setContextLabel("演示沙盒");
		reply.setMocked(true);
		reply.setReply("已收到你的需求" + (StringUtils.hasText(lastQuestion) ? "（「" + lastQuestion + "」）" : "")
				+ "。\n\n在演示模拟模式下，你可以直接体验：\n"
				+ "1. 试卷编辑器的「AI 改题」与题干润色建议；\n"
				+ "2. 阅卷页面的「AI 主观题批改建议」与评分要点拆解；\n"
				+ "3. 统计报告页的「AI 考情总结」与通知中心的「AI 起草通知」。\n\n"
				+ "正式部署后在「系统设置 → AI」填入任意 OpenAI 兼容模型密钥即可切换真实大模型。");
		return reply;
	}

	private void simulateLatency(long ms) {
		try {
			Thread.sleep(ms);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

}
