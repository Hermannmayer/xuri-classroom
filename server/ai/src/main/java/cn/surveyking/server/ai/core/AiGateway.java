package cn.surveyking.server.ai.core;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.security.RateLimiter;
import cn.surveyking.server.core.uitls.OutboundUrlGuard;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.service.SystemService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;































@Service
@RequiredArgsConstructor
@Slf4j
public class AiGateway {

	@Value("${sk.ai.allow-private-endpoints:false}")
	private boolean allowPrivateEndpoints;


	public static final Duration TIMEOUT = Duration.ofSeconds(120);


	private static final Duration LIST_MODELS_TIMEOUT = Duration.ofSeconds(20);


	private static final int MAX_RETRY = 2;


	private static final long RETRY_BACKOFF_MILLIS = 1000L;


	private static final int DEFAULT_RATE_LIMIT_PER_WINDOW = 10;


	private static final long RATE_WINDOW_MILLIS = 60_000L;

	private static final int MAX_IMAGES = 10;

	private static final int MAX_IMAGE_DATA_URL_CHARS = 4 * 1024 * 1024;

	private static final String DEFAULT_BASE_URL = "https://api.openai.com/v1";

	private static final String LEGACY_SILICONFLOW_BASE_URL = "https://api.siliconflow.cn/v1";







	private static final String MSG_NOT_ENABLED = "AI 功能未启用，请先在系统设置里配置模型";

	private static final String MSG_NO_API_KEY = "AI 的 API Key 未配置，请先在系统设置里填写";

	private static final String MSG_NO_MODEL = "没有可用的 AI 模型，请先在系统设置里添加模型";

	private static final String MSG_IMAGE_NOT_SUPPORTED = "当前模型未开启图片输入，请在 系统设置 → AI → 模型目录 勾选「图片」，或换用支持图片的多模态模型";

	private final WebClient webClient;

	private final ObjectMapper objectMapper;

	private final SystemService systemService;

	private final RateLimiter rateLimiter;

	/** 单轮补全：系统提示 + 用户输入；返回 正文与用量 */
	public AiCompletion complete(AiRequest request) {
		if (request == null || (!StringUtils.hasText(request.getSystemPrompt())
				&& !StringUtils.hasText(request.getUserPrompt()))) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "AI 请求内容为空");
		}
		List<AiChatTurn> turns = new ArrayList<>(2);
		if (StringUtils.hasText(request.getSystemPrompt())) {
			turns.add(AiChatTurn.system(request.getSystemPrompt()));
		}
		turns.add(AiChatTurn.user(request.getUserPrompt() == null ? "" : request.getUserPrompt(),
				normalizeImages(request.getImageDataUrls())));
		return dispatch(turns, request.getModel(), request.getScene(), request.getTemperature(), request.isBackground(),
				request.isJsonMode(), request.getMaxTokens(), request.getTimeout());
	}

	/** 多轮对话补全：消息顺序原样下发给模型（第一条通常是 system）；返回 正文与用量 */
	public AiCompletion completeConversation(AiConversation conversation) {
		if (conversation == null || CollectionUtils.isEmpty(conversation.getTurns())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "AI 对话内容为空");
		}
		List<AiChatTurn> turns = conversation.getTurns().stream().filter(Objects::nonNull).toList();
		if (turns.stream().noneMatch(AiChatTurn::isUser)) {

			throw new ErrorCodeException(ErrorCode.ValidationError, "AI 对话里没有问题");
		}
		return dispatch(turns, conversation.getModel(), "chat", conversation.getTemperature(), conversation.isBackground(),
				false, null, null);
	}

	/** 要 JSON 的场景（出卷 / 改题 / 批改建议）：取回正文后把 json 围栏剥掉，只留最外层 JSON */
	public AiCompletion completeJson(AiRequest request) {
		AiRequest effective = request != null && !request.isJsonMode()
				? AiRequest.builder()
					.systemPrompt(request.getSystemPrompt())
					.userPrompt(request.getUserPrompt())
					.model(request.getModel())
					.scene(request.getScene())
					.temperature(request.getTemperature())
					.imageDataUrls(request.getImageDataUrls())
					.background(request.isBackground())
					.jsonMode(true)
					.maxTokens(request.getMaxTokens())
					.timeout(request.getTimeout())
					.build()
				: request;
		AiCompletion completion = complete(effective);
		return AiCompletion.builder().text(stripJsonFence(completion.getText())).model(completion.getModel())
				.promptTokens(completion.getPromptTokens()).completionTokens(completion.getCompletionTokens())
				.totalTokens(completion.getTotalTokens()).costMs(completion.getCostMs()).build();
	}

	/** AI 是否启用（供入口做「按钮置灰」之类的判断，不抛异常） */
	public boolean isEnabled() {
		SystemInfo.AiSetting setting = systemService.getSystemAiSetting();
		return setting != null && Boolean.TRUE.equals(setting.getEnabled());
	}

	/** 当前可用的默认模型（没配置时返回 null） */
	public String defaultModel() {
		return resolveDefaultModel(systemService.getSystemAiSetting());
	}

	/** 「现在能不能聊」的自检：口径与 #complete 完全一致，但不抛异常、不调模型 */
	public AiReadiness readiness() {
		Resolution resolution = resolve();
		if (resolution.reason() != null) {
			return AiReadiness.notReady(resolution.reason());
		}
		if (!StringUtils.hasText(resolution.model())) {
			return AiReadiness.notReady(MSG_NO_MODEL);
		}
		return AiReadiness.ready(resolution.model(), supportsImage(resolution.model()));
	}

	/** 按场景与是否含图解析最终会路由到的模型（供调用方做前置能力校验） */
	public String resolveModelForScene(String scene, boolean hasImages) {
		Resolution resolution = resolve();
		if (resolution.reason() != null) {
			return null;
		}
		return resolveModelForScene(resolution.setting(), null, scene, hasImages, resolution.model());
	}

	/** 指定模型（为空时看默认模型）是否在「系统设置 → AI → 模型目录」里勾了图片输入；没配置一律 false */
	public boolean supportsImage(String model) {
		SystemInfo.AiSetting setting = systemService.getSystemAiSetting();
		if (setting == null) {
			return false;
		}
		String target = StringUtils.hasText(model) ? model.trim() : resolveDefaultModel(setting);
		if (!StringUtils.hasText(target)) {
			return false;
		}
		SystemInfo.AiSetting.ModelMeta meta = modelMeta(setting, target);
		if (meta == null || CollectionUtils.isEmpty(meta.getInputTypes())) {
			return false;
		}
		return meta.getInputTypes().stream().filter(StringUtils::hasText)
				.anyMatch(inputType -> "image".equalsIgnoreCase(inputType.trim()));
	}

	private SystemInfo.AiSetting.ModelMeta modelMeta(SystemInfo.AiSetting setting, String model) {
		Map<String, SystemInfo.AiSetting.ModelMeta> metas = setting.getModelMeta();
		if (metas == null || metas.isEmpty()) {
			return null;
		}
		SystemInfo.AiSetting.ModelMeta meta = metas.get(model);
		if (meta != null) {
			return meta;
		}
		for (Map.Entry<String, SystemInfo.AiSetting.ModelMeta> entry : metas.entrySet()) {
			if (entry.getKey() != null && model.equalsIgnoreCase(entry.getKey().trim())) {
				return entry.getValue();
			}
		}
		return null;
	}



	/** 两条入口的公共后半段：解析配置 → 组装 payload → 限流 → 带重试地调用 */
	private AiCompletion dispatch(List<AiChatTurn> turns, String requestedModel, String scene, Double temperature,
			boolean background, boolean jsonMode, Integer maxTokens, Duration timeout) {
		Resolution resolution = resolve();
		if (resolution.reason() != null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, resolution.reason());
		}

		boolean hasImages = turns.stream().anyMatch(turn -> turn != null && !CollectionUtils.isEmpty(turn.imageDataUrls()));
		String model = resolveModelForScene(resolution.setting(), requestedModel, scene, hasImages, resolution.model());
		if (!StringUtils.hasText(model)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, MSG_NO_MODEL);
		}
		assertImageSupport(turns, model);
		String url = chatCompletionsUrl(resolution.setting());
		assertNotTooFrequent(background);
		return callWithRetry(url, resolution.apiKey(),
				buildPayload(turns, model, temperature, jsonMode, maxTokens), model, jsonMode,
				timeout == null ? TIMEOUT : timeout);
	}

	/** 按显式指定 > 精确场景配置 > 能力槽位（vision/fast/reasoning） > 默认模型路由 */
	private String resolveModelForScene(SystemInfo.AiSetting setting, String requestedModel, String scene,
			boolean hasImages, String fallbackDefault) {
		if (StringUtils.hasText(requestedModel)) {
			return requestedModel.trim();
		}
		if (setting == null || setting.getSceneModels() == null || setting.getSceneModels().isEmpty()) {
			return fallbackDefault;
		}
		Map<String, String> sceneModels = setting.getSceneModels();
		if (StringUtils.hasText(scene)) {
			String exact = sceneModels.get(scene.trim());
			if (StringUtils.hasText(exact)) {
				return exact.trim();
			}
		}
		if (hasImages && StringUtils.hasText(sceneModels.get("vision"))) {
			return sceneModels.get("vision").trim();
		}
		String slot = resolveSceneSlot(scene);
		if (slot != null && StringUtils.hasText(sceneModels.get(slot))) {
			return sceneModels.get(slot).trim();
		}
		return fallbackDefault;
	}

	private static String resolveSceneSlot(String scene) {
		if (!StringUtils.hasText(scene)) {
			return null;
		}
		return switch (scene.trim()) {
			case "grade_batch", "paper_check", "grade_suggest" -> "reasoning";
			case "repo_audit", "practice_recommend", "paper_pick", "notice_draft", "chat" -> "fast";
			case "import_image", "vision" -> "vision";
			default -> null;
		};
	}

	/** 解析「现在能不能调模型」：不能调时把中文原因带出来（#readiness() 与 #dispatch 共用） */
	private Resolution resolve() {
		SystemInfo.AiSetting setting = systemService.getSystemAiSetting();
		if (setting == null || !Boolean.TRUE.equals(setting.getEnabled())) {
			return new Resolution(setting, null, null, MSG_NOT_ENABLED);
		}
		String apiKey = resolveApiKey(setting);
		if (!StringUtils.hasText(apiKey)) {
			return new Resolution(setting, null, null, MSG_NO_API_KEY);
		}
		return new Resolution(setting, apiKey, resolveDefaultModel(setting), null);
	}


	private record Resolution(SystemInfo.AiSetting setting, String apiKey, String model, String reason) {
	}

	/** 每用户窗口限流 */
	private void assertNotTooFrequent(boolean background) {
		if (background) {
			return;
		}
		SystemInfo.AiSetting setting = systemService.getSystemAiSetting();
		int perWindow = setting == null || setting.getRateLimitPerMinute() == null ? DEFAULT_RATE_LIMIT_PER_WINDOW
				: Math.max(1, setting.getRateLimitPerMinute().intValue());
		String userId = SecurityContextUtils.getUserId();
		if (!rateLimiter.tryAcquire("ai:gateway:" + userId, perWindow, RATE_WINDOW_MILLIS)) {
			throw new ErrorCodeException(ErrorCode.ValidationError,
					"AI 调用过于频繁（每分钟上限 " + perWindow + " 次），请稍等几秒再试");
		}
	}

	private Map<String, Object> buildPayload(List<AiChatTurn> turns, String model, Double temperature,
			boolean jsonMode, Integer maxTokens) {
		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("model", model);
		payload.put("stream", Boolean.FALSE);
		List<Map<String, Object>> messages = new ArrayList<>(turns.size());
		for (AiChatTurn turn : turns) {
			Map<String, Object> message = new LinkedHashMap<>(2);
			message.put("role", turn.role());
			message.put("content", turn.hasImages() ? contentWithImages(turn.content(), turn.imageDataUrls())
					: (turn.content() == null ? "" : turn.content()));
			messages.add(message);
		}
		payload.put("messages", messages);
		if (temperature != null) {
			payload.put("temperature", temperature);
		}
		if (maxTokens != null && maxTokens > 0) {
			payload.put("max_tokens", maxTokens);
		}
		if (jsonMode) {
			payload.put("response_format", Map.of("type", "json_object"));
		}
		return payload;
	}

	/** 有图消息的 content：OpenAI 兼容的多段数组（文本段 + image_url 段） */
	private List<Map<String, Object>> contentWithImages(String text, List<String> imageDataUrls) {
		List<Map<String, Object>> parts = new ArrayList<>(imageDataUrls.size() + 1);
		Map<String, Object> textPart = new LinkedHashMap<>(2);
		textPart.put("type", "text");
		textPart.put("text", text == null ? "" : text);
		parts.add(textPart);
		for (String dataUrl : imageDataUrls) {
			Map<String, Object> imagePart = new LinkedHashMap<>(2);
			imagePart.put("type", "image_url");
			imagePart.put("image_url", Map.of("url", dataUrl));
			parts.add(imagePart);
		}
		return parts;
	}

	/** 图片张数与单张体积的闸门：超限给中文错误，日志只记张数 */
	private List<String> normalizeImages(List<String> imageDataUrls) {
		if (imageDataUrls == null || imageDataUrls.isEmpty()) {
			return List.of();
		}
		List<String> kept = new ArrayList<>(Math.min(imageDataUrls.size(), MAX_IMAGES));
		for (String dataUrl : imageDataUrls) {
			if (!StringUtils.hasText(dataUrl)) {
				continue;
			}
			if (kept.size() >= MAX_IMAGES) {
				throw new ErrorCodeException(ErrorCode.ValidationError,
						"一次最多给 AI 发 " + MAX_IMAGES + " 张图片，请分批量再试");
			}
			String value = dataUrl.trim();
			if (value.length() > MAX_IMAGE_DATA_URL_CHARS) {
				throw new ErrorCodeException(ErrorCode.ValidationError,
						"图片过大：单张图片的 data URL 不能超过 4MB，请先压缩或降低分辨率");
			}
			kept.add(value);
		}
		return kept;
	}

	private void assertImageSupport(List<AiChatTurn> turns, String model) {
		int images = turns.stream().filter(AiChatTurn::hasImages).mapToInt(turn -> turn.imageDataUrls().size()).sum();
		if (images == 0) {
			return;
		}
		if (!supportsImage(model)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, MSG_IMAGE_NOT_SUPPORTED);
		}
		log.info("AI 请求附带图片: model={}, images={}", model, images);
	}

	/** 带指数退避的调用：按 AiErrorCode 分类错误，仅对可重试异常退避重试，保留真实根因 */
	private AiCompletion callWithRetry(String url, String apiKey, Map<String, Object> payload, String model,
			boolean jsonMode, Duration timeout) {
		AiCallException last = null;
		long start = System.currentTimeMillis();
		for (int attempt = 0; attempt <= MAX_RETRY; attempt++) {
			try {
				return doCall(url, apiKey, payload, model, jsonMode, timeout, start);
			}
			catch (AiCallException e) {
				if (!e.isRetryable()) {
					throw e;
				}
				last = e;
			}
			catch (WebClientResponseException e) {
				AiCallException classified = classifyHttpError(e);
				if (!classified.isRetryable()) {
					throw classified;
				}
				last = classified;
			}
			catch (ErrorCodeException e) {
				throw e;
			}
			catch (Exception e) {
				last = classifyTransportError(e);
				if (!last.isRetryable()) {
					throw last;
				}
			}
			if (attempt < MAX_RETRY) {
				long wait = last.getAiErrorCode() == AiErrorCode.RATE_LIMITED
						? (attempt == 0 ? 3000L : 8000L)
						: (RETRY_BACKOFF_MILLIS << attempt);
				log.warn("AI 调用失败 [{}]，{} ms 后重试（第 {} 次）：{}", last.getAiErrorCode(), wait, attempt + 1,
						last.getMessage());
				sleepQuietly(wait);
				if (Thread.currentThread().isInterrupted()) {
					break;
				}
			}
		}
		throw last != null ? last
				: new AiCallException(AiErrorCode.NETWORK_ERROR, "AI 调用失败（已重试 " + MAX_RETRY + " 次）");
	}

	private AiCallException classifyHttpError(WebClientResponseException e) {
		int code = e.getStatusCode().value();
		if (code == 401 || code == 403) {
			return new AiCallException(AiErrorCode.AUTH_FAILED,
					AiErrorCode.AUTH_FAILED.getUserMessage() + "（HTTP " + code + "）", e);
		}
		if (code == 402) {
			return new AiCallException(AiErrorCode.QUOTA_EXCEEDED,
					AiErrorCode.QUOTA_EXCEEDED.getUserMessage() + "（HTTP 402）", e);
		}
		if (code == 404) {
			return new AiCallException(AiErrorCode.MODEL_UNAVAILABLE,
					AiErrorCode.MODEL_UNAVAILABLE.getUserMessage() + "（HTTP 404）", e);
		}
		if (code == 429) {
			return new AiCallException(AiErrorCode.RATE_LIMITED, AiErrorCode.RATE_LIMITED.getUserMessage(), e);
		}
		if (code >= 400 && code < 500) {
			return new AiCallException(AiErrorCode.MODEL_UNAVAILABLE, "AI 调用失败：" + describe(e), e);
		}
		return new AiCallException(AiErrorCode.NETWORK_ERROR, "上游 AI 服务异常：" + describe(e), e);
	}

	private AiCallException classifyTransportError(Exception e) {
		Throwable cur = e;
		while (cur != null) {
			if (cur instanceof java.util.concurrent.TimeoutException
					|| cur instanceof io.netty.handler.timeout.ReadTimeoutException
					|| cur instanceof java.net.SocketTimeoutException) {
				return new AiCallException(AiErrorCode.TIMEOUT, AiErrorCode.TIMEOUT.getUserMessage(), e);
			}
			cur = cur.getCause();
		}
		return new AiCallException(AiErrorCode.NETWORK_ERROR, "AI 网络调用失败：" + describe(e), e);
	}

	private AiCompletion doCall(String url, String apiKey, Map<String, Object> payload, String model, boolean jsonMode,
			Duration timeout, long start) {
		String body = webClient.post().uri(url).header("Authorization", "Bearer " + apiKey)
				.header("Content-Type", "application/json").bodyValue(payload).retrieve().bodyToMono(String.class)
				.block(timeout);
		long cost = System.currentTimeMillis() - start;
		if (!StringUtils.hasText(body)) {
			throw new AiCallException(AiErrorCode.NETWORK_ERROR, "模型返回了空响应");
		}
		JsonNode root = objectMapper.readTree(body);
		JsonNode choice = root.path("choices").path(0);
		String finishReason = choice.path("finish_reason").asText("");
		if (jsonMode && "length".equalsIgnoreCase(finishReason)) {
			throw new AiCallException(AiErrorCode.JSON_TRUNCATED, AiErrorCode.JSON_TRUNCATED.getUserMessage());
		}
		String text = choice.path("message").path("content").asText(null);
		if (!StringUtils.hasText(text)) {
			text = choice.path("text").asText(null);
		}
		if (!StringUtils.hasText(text)) {
			throw new AiCallException(AiErrorCode.JSON_INVALID, "模型没有返回内容");
		}
		JsonNode usage = root.path("usage");
		int promptTokens = usage.path("prompt_tokens").asInt(0);
		int completionTokens = usage.path("completion_tokens").asInt(0);
		int totalTokens = usage.path("total_tokens").asInt(promptTokens + completionTokens);
		String usedModel = root.path("model").asText(model);
		log.info("AI 调用成功: model={}, promptTokens={}, completionTokens={}, costMs={}", usedModel, promptTokens,
				completionTokens, cost);
		return AiCompletion.builder().text(text).model(usedModel).promptTokens(promptTokens)
				.completionTokens(completionTokens).totalTokens(totalTokens).costMs(cost).build();
	}

	private String resolveApiKey(SystemInfo.AiSetting setting) {
		return StringUtils.hasText(setting.getApiKey()) ? setting.getApiKey().trim()
				: (StringUtils.hasText(setting.getToken()) ? setting.getToken().trim() : null);
	}

	private String resolveDefaultModel(SystemInfo.AiSetting setting) {
		if (setting == null) {
			return null;
		}
		List<String> models = setting.getModels() == null ? List.of()
				: setting.getModels().stream().filter(StringUtils::hasText).map(String::trim).distinct().toList();
		if (StringUtils.hasText(setting.getDefaultModel())) {
			return setting.getDefaultModel().trim();
		}
		return models.isEmpty() ? null : models.get(0);
	}

	/** 拉取服务商支持的模型列表（OpenAI 兼容的 `GET {base}/models`）；返回 去重排序后的模型 id；为空时抛中文错误（说明可能不是标准 OpenAI 兼容端点） */
	public java.util.List<String> listModels() {
		return listModels(null);
	}

	/** 同上，但允许用「表单里还没保存的值」先试一次 */
	public java.util.List<String> listModels(SystemInfo.AiSetting preview) {
		SystemInfo.AiSetting effective = effectiveSetting(preview);
		String apiKey = resolveApiKey(effective);
		if (!StringUtils.hasText(apiKey)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, MSG_NO_API_KEY);
		}
		String url = apiBase(effective) + "/models";
		String body;
		try {
			body = webClient.get().uri(url).header("Authorization", "Bearer " + apiKey).retrieve()
					.bodyToMono(String.class).block(LIST_MODELS_TIMEOUT);
		}
		catch (WebClientResponseException e) {
			log.warn("获取模型列表失败：HTTP {}, url={}", e.getStatusCode().value(), url);
			throw new ErrorCodeException(ErrorCode.ValidationError,
					"获取模型列表失败：HTTP " + e.getStatusCode().value());
		}
		catch (Exception e) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "获取模型列表失败：" + describe(e));
		}
		if (!StringUtils.hasText(body)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "获取模型列表失败：服务商返回了空响应");
		}
		JsonNode root;
		try {
			root = objectMapper.readTree(body);
		}
		catch (Exception e) {
			log.warn("获取模型列表失败：响应不是合法 JSON, url={}, {}", url, e.getMessage());
			throw new ErrorCodeException(ErrorCode.ValidationError,
					"获取模型列表失败：服务商返回的不是合法 JSON，请检查接口地址是否正确");
		}
		JsonNode list = root.isArray() ? root : root.path("data");
		if (!list.isArray()) {
			list = root.path("models");
		}
		java.util.LinkedHashSet<String> models = new java.util.LinkedHashSet<>();
		if (list.isArray()) {
			for (JsonNode node : list) {

				String id = node.isTextual() ? node.asText() : node.path("id").asText(null);
				if (!StringUtils.hasText(id)) {
					id = node.path("name").asText(null);
				}
				if (StringUtils.hasText(id)) {
					models.add(id.trim());
				}
			}
		}
		if (models.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError,
					"服务商没有返回任何模型，可能不是标准 OpenAI 兼容端点（需要支持 GET /models）");
		}
		java.util.List<String> result = new java.util.ArrayList<>(models);
		java.util.Collections.sort(result);
		return result;
	}

	/** 存库配置 + 表单预览值合成一份「这次请求用哪套配置」；preview 只认 baseUrl / apiKey */
	private SystemInfo.AiSetting effectiveSetting(SystemInfo.AiSetting preview) {
		SystemInfo.AiSetting stored = systemService.getSystemAiSetting();
		SystemInfo.AiSetting effective = new SystemInfo.AiSetting();
		if (stored != null) {
			effective.setEnabled(stored.getEnabled());
			effective.setBaseUrl(stored.getBaseUrl());
			effective.setApiKey(stored.getApiKey());
			effective.setToken(stored.getToken());
			effective.setModels(stored.getModels());
			effective.setDefaultModel(stored.getDefaultModel());
		}
		if (preview != null) {
			if (StringUtils.hasText(preview.getBaseUrl())) {
				String previewBase = normalizeBaseUrl(preview.getBaseUrl());
				String storedBase = stored != null && StringUtils.hasText(stored.getBaseUrl())
						? normalizeBaseUrl(stored.getBaseUrl()) : null;
				if (!Objects.equals(previewBase, storedBase)) {
					effective.setApiKey(null);
					effective.setToken(null);
				}
				effective.setBaseUrl(preview.getBaseUrl().trim());
			}

			if (StringUtils.hasText(preview.getApiKey())) {
				effective.setApiKey(preview.getApiKey().trim());
			}
		}
		return effective;
	}

	/** baseUrl 归一化：补默认值、校验协议、去掉尾部斜杠与误填的 /chat/completions */
	private String apiBase(SystemInfo.AiSetting setting) {
		String baseUrl = setting.getBaseUrl();
		if (!StringUtils.hasText(baseUrl)) {
			baseUrl = !StringUtils.hasText(setting.getApiKey()) && StringUtils.hasText(setting.getToken())
					? LEGACY_SILICONFLOW_BASE_URL : DEFAULT_BASE_URL;
		}
		baseUrl = normalizeBaseUrl(baseUrl);
		if (!allowPrivateEndpoints) {
			OutboundUrlGuard.requireAiHttpUrl(baseUrl);
		}
		return baseUrl;
	}

	private static String normalizeBaseUrl(String rawUrl) {
		String baseUrl = rawUrl.trim();
		if (!baseUrl.startsWith("https://") && !baseUrl.startsWith("http://")) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "模型服务地址必须以 http:// 或 https:// 开头");
		}
		baseUrl = baseUrl.replaceAll("/+$", "");
		if (baseUrl.endsWith("/chat/completions")) {
			baseUrl = baseUrl.substring(0, baseUrl.length() - "/chat/completions".length());
		}
		return baseUrl;
	}

	/** 与 OpenAiCompatibleChatServiceImpl 同一套 baseUrl 规则（含旧 SiliconFlow token 的兜底） */
	private String chatCompletionsUrl(SystemInfo.AiSetting setting) {
		return apiBase(setting) + "/chat/completions";
	}

	private static final java.util.regex.Pattern THINK_BLOCK = java.util.regex.Pattern
			.compile("(?is)<think\\b[^>]*>.*?</think>");

	/** 剥掉推理模型的 <think>...</think> 块、```json 围栏与前后废话，只留最外层配平的 JSON */
	static String stripJsonFence(String text) {
		if (!StringUtils.hasText(text)) {
			throw new IllegalStateException("模型没有返回内容");
		}
		String value = THINK_BLOCK.matcher(text).replaceAll("").trim();
		int strayCloseThink = value.toLowerCase(java.util.Locale.ROOT).indexOf("</think>");
		if (strayCloseThink >= 0) {
			value = value.substring(strayCloseThink + "</think>".length()).trim();
		}
		int openFence = value.indexOf("```");
		if (openFence >= 0) {
			int firstLineEnd = value.indexOf('\n', openFence);
			int bodyStart = firstLineEnd < 0 ? openFence + 3 : firstLineEnd + 1;
			int closeFence = value.indexOf("```", bodyStart);
			if (closeFence > bodyStart) {
				value = value.substring(bodyStart, closeFence).trim();
			}
			else if (openFence == 0) {
				value = value.substring(bodyStart).trim();
			}
		}
		int objectStart = value.indexOf('{');
		int arrayStart = value.indexOf('[');
		int start = objectStart < 0 ? arrayStart : (arrayStart < 0 ? objectStart : Math.min(objectStart, arrayStart));
		if (start < 0) {
			throw new IllegalStateException("模型返回的不是 JSON：" + truncate(value, 120));
		}
		int end = findMatchingJsonEnd(value, start);
		if (end <= start) {
			throw new IllegalStateException("模型返回的不是完整 JSON：" + truncate(value, 120));
		}
		return value.substring(start, end + 1);
	}

	private static int findMatchingJsonEnd(String text, int start) {
		char open = text.charAt(start);
		char close = open == '{' ? '}' : ']';
		int depth = 0;
		boolean inString = false;
		boolean escaped = false;
		for (int i = start; i < text.length(); i++) {
			char c = text.charAt(i);
			if (inString) {
				if (escaped) {
					escaped = false;
				}
				else if (c == '\\') {
					escaped = true;
				}
				else if (c == '"') {
					inString = false;
				}
				continue;
			}
			if (c == '"') {
				inString = true;
			}
			else if (c == open) {
				depth++;
			}
			else if (c == close) {
				depth--;
				if (depth == 0) {
					return i;
				}
			}
		}
		return -1;
	}

	private String describe(Exception e) {
		if (e == null) {
			return "未知错误";
		}
		if (e instanceof WebClientResponseException response) {
			log.warn("AI 上游响应异常：HTTP {}", response.getStatusCode().value());
			return "HTTP " + response.getStatusCode().value();
		}
		String message = e.getMessage();
		if (message != null && message.contains("Timeout")) {
			return "调用超时（" + TIMEOUT.toSeconds() + " 秒）";
		}
		return StringUtils.hasText(message) ? truncate(message, 200) : e.getClass().getSimpleName();
	}

	private static String truncate(String text, int max) {
		if (text == null) {
			return "";
		}
		String oneLine = text.replaceAll("\\s+", " ").trim();
		return oneLine.length() <= max ? oneLine : oneLine.substring(0, max) + "…";
	}

	private void sleepQuietly(long millis) {
		try {
			Thread.sleep(millis);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

}
