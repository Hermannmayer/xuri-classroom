package cn.surveyking.server.ai.controller;

import cn.surveyking.server.ai.domain.ChatRequest;
import cn.surveyking.server.ai.domain.ConversationRequest;
import cn.surveyking.server.ai.domain.ConversationResponse;
import cn.surveyking.server.ai.domain.EventTypeEnum;
import cn.surveyking.server.ai.domain.ModelType;
import cn.surveyking.server.ai.domain.StreamResponseEvent;
import cn.surveyking.server.ai.service.ChatService;
import cn.surveyking.server.ai.service.ConversationCacheService;
import cn.surveyking.server.core.annotation.RequireFeature;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.security.RateLimiter;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.service.AiUsageService;
import cn.surveyking.server.service.SystemService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Flux;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

@RestController
@RequestMapping("${api.prefix}/ai/chat")
@RequireFeature("ai")
public class ChatController {

	private static final long RATE_WINDOW_MILLIS = 60_000L;

	private static final String SCENE_ANSWER_ANALYSIS = "answer_analysis";

	private static final String ANSWER_ANALYSIS_SYSTEM_PROMPT = String.join("\n", "你是一名严谨的考试讲解老师。",
			"你的任务是根据用户提供的题目、选项和标准答案生成答案解析。", "输出要求：", "1. 使用简体中文。", "2. 先直接给出正确答案。", "3. 再解释考点、解题思路和判断依据。",
			"4. 如果是选择题，简要说明错误选项为什么不对。", "5. 直接输出解析正文，不要输出寒暄、提示词复述或 Markdown 标题。");

	@Autowired
	private ChatService chatService;

	@Autowired
	private ConversationCacheService conversationCacheService;

	@Autowired(required = false)
	private RateLimiter rateLimiter;

	@Autowired(required = false)
	private AiUsageService aiUsageService;

	@Autowired(required = false)
	private SystemService systemService;

	@GetMapping("/models")
	@PreAuthorize("hasAuthority('ai:use') or hasRole('admin')")
	public List<ModelType> getModels() {
		return chatService.getAllModelTypes();
	}

	@PostMapping("/create-conversation")
	@PreAuthorize("hasAuthority('ai:use') or hasRole('admin')")
	public ConversationResponse createConversation(
			@RequestBody(required = false) ConversationRequest conversationRequest,
			@RequestParam(required = false) String model) {
		return createConversationInternal(conversationRequest, model);
	}

	@PostMapping("/answer-analysis/create-conversation")
	@PreAuthorize("hasAuthority('ai:use') or hasRole('admin')")
	public ConversationResponse createAnswerAnalysisConversation(
			@RequestBody(required = false) ConversationRequest conversationRequest,
			@RequestParam(required = false) String model) {
		if (conversationRequest == null) {
			conversationRequest = new ConversationRequest();
		}
		if (!StringUtils.hasText(conversationRequest.getTitle())) {
			conversationRequest.setTitle("题目AI解析");
		}
		return createConversationInternal(conversationRequest, model);
	}

	/** 关闭对话并清理缓存 */
	@PostMapping("/close-conversation")
	@PreAuthorize("hasAuthority('ai:use') or hasRole('admin')")
	public void closeConversation(@RequestParam String conversationId) {
		conversationCacheService.closeConversation(SecurityContextUtils.getUserId(), conversationId);
	}

	@PostMapping("/answer-analysis/close-conversation")
	@PreAuthorize("hasAuthority('ai:use') or hasRole('admin')")
	public void closeAnswerAnalysisConversation(@RequestParam String conversationId) {
		conversationCacheService.closeConversation(SecurityContextUtils.getUserId(), conversationId);
	}

	/** 创建聊天流 - 使用GET请求和缓存的消息历史；返回 聊天响应流 */
	@GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	@PreAuthorize("hasAuthority('ai:use') or hasRole('admin')")
	public Flux<StreamResponseEvent> createChatStream(@RequestParam(value = "content", required = false) String content,
			@RequestParam(value = "model", required = false) String model,
			@RequestParam(value = "conversation_id", required = false) String conversationId,
			@RequestParam(value = "locale", required = false) String locale) {
		return createChatStreamInternal(content, model, conversationId, null, locale, true);
	}

	@GetMapping(value = "/answer-analysis/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	@PreAuthorize("hasAuthority('ai:use') or hasRole('admin')")
	public Flux<StreamResponseEvent> createAnswerAnalysisStream(
			@RequestParam(value = "content", required = false) String content,
			@RequestParam(value = "model", required = false) String model,
			@RequestParam(value = "conversation_id", required = false) String conversationId) {
		if (!StringUtils.hasText(content)) {
			return Flux.just(new StreamResponseEvent(EventTypeEnum.error, "题目内容不能为空"));
		}
		return createChatStreamInternal(content, model, conversationId, ANSWER_ANALYSIS_SYSTEM_PROMPT, null, false);
	}

	private ConversationResponse createConversationInternal(ConversationRequest conversationRequest, String model) {
		ConversationResponse response = chatService.createConversation(conversationRequest, model);
		conversationCacheService.createConversation(SecurityContextUtils.getUserId(), response.getId());
		return response;
	}

	private Flux<StreamResponseEvent> createChatStreamInternal(String content, String model, String conversationId,
			String systemPrompt, String locale, boolean allowDefaultContent) {
		String userId = SecurityContextUtils.isAuthenticated() ? SecurityContextUtils.getUserId() : null;
		if (rateLimiter != null) {
			SystemInfo.AiSetting setting = systemService == null ? null : systemService.getSystemAiSetting();
			int perWindow = setting == null || setting.getRateLimitPerMinute() == null
					? AiUsageService.DEFAULT_RATE_LIMIT_PER_MINUTE
					: Math.max(1, setting.getRateLimitPerMinute().intValue());
			String bucket = "ai:chat:" + (StringUtils.hasText(userId) ? userId : "anon");
			if (!rateLimiter.tryAcquire(bucket, perWindow, RATE_WINDOW_MILLIS)) {
				return Flux.just(new StreamResponseEvent(EventTypeEnum.error, "AI 对话过于频繁，请稍后再试"));
			}
		}
		if (aiUsageService != null) {
			try {
				aiUsageService.assertQuota(userId);
			}
			catch (ErrorCodeException e) {
				return Flux.just(new StreamResponseEvent(EventTypeEnum.error, e.getMessage()));
			}
		}

		ChatRequest chatRequest = buildChatRequest(content, model, conversationId, systemPrompt, locale,
				allowDefaultContent);
		String scene = ANSWER_ANALYSIS_SYSTEM_PROMPT.equals(systemPrompt) ? SCENE_ANSWER_ANALYSIS
				: AiUsageService.SCENE_CHAT;
		int promptTokens = estimatePromptTokens(chatRequest);
		long startMs = System.currentTimeMillis();
		AtomicInteger completionChars = new AtomicInteger();
		AtomicBoolean recorded = new AtomicBoolean(false);

		return chatService.createChatStream(chatRequest, conversationId, model).doOnNext(event -> {
			if (event == null || event.getEventType() == null) {
				return;
			}
			if (event.getEventType() == EventTypeEnum.in_progress) {
				if (event.getContent() != null) {
					completionChars.addAndGet(event.getContent().length());
				}
				if (event.getReasoningContent() != null) {
					completionChars.addAndGet(event.getReasoningContent().length());
				}
			}
			else if (event.getEventType() == EventTypeEnum.done) {
				if (recorded.compareAndSet(false, true) && aiUsageService != null) {
					aiUsageService.record(userId, scene, model, promptTokens, estimateTokens(completionChars.get()),
							System.currentTimeMillis() - startMs, "ok", null);
				}
			}
			else if (event.getEventType() == EventTypeEnum.error) {
				if (recorded.compareAndSet(false, true) && aiUsageService != null) {
					aiUsageService.record(userId, scene, model, promptTokens, 0,
							System.currentTimeMillis() - startMs, "error", event.getContent());
				}
			}
		}).doOnError(err -> {
			if (recorded.compareAndSet(false, true) && aiUsageService != null) {
				aiUsageService.record(userId, scene, model, promptTokens, 0, System.currentTimeMillis() - startMs,
						"error", err.getMessage());
			}
		});
	}

	private static int estimatePromptTokens(ChatRequest request) {
		int chars = request.getSystemPrompt() == null ? 0 : request.getSystemPrompt().length();
		if (request.getAdditionalMessages() != null) {
			for (ChatRequest.EnterMessage msg : request.getAdditionalMessages()) {
				if (msg != null && msg.getContent() != null) {
					chars += msg.getContent().length();
				}
			}
		}
		return estimateTokens(chars);
	}

	private static int estimateTokens(int chars) {
		return chars <= 0 ? 0 : Math.max(1, (chars + 1) / 2);
	}

	private ChatRequest buildChatRequest(String content, String model, String conversationId, String systemPrompt,
			String locale, boolean allowDefaultContent) {
		ChatRequest chatRequest = new ChatRequest();
		chatRequest.setConversationId(conversationId);
		chatRequest.setModel(model);
		chatRequest.setSystemPrompt(systemPrompt);
		chatRequest.setLocale(locale);

		String userId = SecurityContextUtils.getUserId();
		String trimmedContent = StringUtils.hasText(content) ? content.trim() : null;
		if (trimmedContent != null && conversationId != null) {
			ChatRequest.EnterMessage userMessage = new ChatRequest.EnterMessage();
			userMessage.setRole("user");
			userMessage.setContent(trimmedContent);
			conversationCacheService.addMessage(userId, conversationId, userMessage);
		}

		List<ChatRequest.EnterMessage> cachedMessages = conversationId != null
				? conversationCacheService.getMessages(userId, conversationId) : new ArrayList<>();
		if (cachedMessages.isEmpty() && trimmedContent != null) {
			ChatRequest.EnterMessage defaultMessage = new ChatRequest.EnterMessage();
			defaultMessage.setRole("user");
			defaultMessage.setContent(trimmedContent);
			cachedMessages = new ArrayList<>();
			cachedMessages.add(defaultMessage);
		}
		chatRequest.setAdditionalMessages(cachedMessages);

		if (allowDefaultContent
				&& (chatRequest.getAdditionalMessages() == null || chatRequest.getAdditionalMessages().isEmpty())) {
			List<ChatRequest.EnterMessage> messages = new ArrayList<>();
			ChatRequest.EnterMessage defaultMessage = new ChatRequest.EnterMessage();
			defaultMessage.setRole("user");
			defaultMessage.setContent("请生成一个问卷");
			messages.add(defaultMessage);
			chatRequest.setAdditionalMessages(messages);
		}
		return chatRequest;
	}

}
