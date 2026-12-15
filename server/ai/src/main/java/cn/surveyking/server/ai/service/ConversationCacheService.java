package cn.surveyking.server.ai.service;

import cn.surveyking.server.ai.domain.ChatRequest;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

@Service
public class ConversationCacheService {

	private final ConcurrentHashMap<String, ConversationCache> conversationMap = new ConcurrentHashMap<>();

	private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
		Thread thread = new Thread(runnable, "conversation-cache-cleaner");
		thread.setDaemon(true);
		return thread;
	});

	public ConversationCacheService() {
		scheduler.scheduleAtFixedRate(this::cleanExpiredConversations, 1, 1, TimeUnit.MINUTES);
	}

	@PreDestroy
	public void shutdown() {
		scheduler.shutdownNow();
	}

	/** 创建新对话缓存（按当前用户隔离） */
	public void createConversation(String conversationId) {
		createConversation(currentUserId(), conversationId);
	}

	/** 创建新对话缓存（按指定用户隔离） */
	public void createConversation(String userId, String conversationId) {
		String key = scopeKey(userId, conversationId);
		if (key != null) {
			conversationMap.put(key, new ConversationCache());
		}
	}

	/** 添加消息到对话（按当前用户隔离） */
	public void addMessage(String conversationId, ChatRequest.EnterMessage message) {
		addMessage(currentUserId(), conversationId, message);
	}

	/** 添加消息到对话（按指定用户隔离） */
	public void addMessage(String userId, String conversationId, ChatRequest.EnterMessage message) {
		String key = scopeKey(userId, conversationId);
		if (key == null || message == null) {
			return;
		}
		ConversationCache cache = conversationMap.get(key);
		if (cache != null) {
			cache.addMessage(message);
			cache.updateLastAccessTime();
		}
	}

	/** 获取对话历史消息（按当前用户隔离） */
	public List<ChatRequest.EnterMessage> getMessages(String conversationId) {
		return getMessages(currentUserId(), conversationId);
	}

	/** 获取对话历史消息（按指定用户隔离） */
	public List<ChatRequest.EnterMessage> getMessages(String userId, String conversationId) {
		String key = scopeKey(userId, conversationId);
		if (key == null) {
			return new ArrayList<>();
		}
		ConversationCache cache = conversationMap.get(key);
		if (cache != null) {
			cache.updateLastAccessTime();
			return cache.getMessages();
		}
		return new ArrayList<>();
	}

	/** 关闭并清理对话（按当前用户隔离） */
	public void closeConversation(String conversationId) {
		closeConversation(currentUserId(), conversationId);
	}

	/** 关闭并清理对话（按指定用户隔离） */
	public void closeConversation(String userId, String conversationId) {
		String key = scopeKey(userId, conversationId);
		if (key != null) {
			conversationMap.remove(key);
		}
	}

	private String currentUserId() {
		return SecurityContextUtils.isAuthenticated() ? SecurityContextUtils.getUserId() : null;
	}

	private static String scopeKey(String userId, String conversationId) {
		if (!StringUtils.hasText(conversationId)) {
			return null;
		}
		String owner = StringUtils.hasText(userId) ? userId.trim() : "anonymous";
		return owner + ":" + conversationId.trim();
	}

	/** 清理过期的对话（超过10分钟未访问） */
	private void cleanExpiredConversations() {
		LocalDateTime now = LocalDateTime.now();
		List<String> expiredIds = conversationMap.entrySet().stream()
				.filter(entry -> ChronoUnit.MINUTES.between(entry.getValue().getLastAccessTime(), now) > 10)
				.map(entry -> entry.getKey()).collect(Collectors.toList());

		expiredIds.forEach(conversationMap::remove);
	}

	private static class ConversationCache {

		private final List<ChatRequest.EnterMessage> messages = new CopyOnWriteArrayList<>();

		private volatile LocalDateTime lastAccessTime = LocalDateTime.now();

		public void addMessage(ChatRequest.EnterMessage message) {
			messages.add(message);
		}

		public List<ChatRequest.EnterMessage> getMessages() {
			return Collections.unmodifiableList(new ArrayList<>(messages));
		}

		public void updateLastAccessTime() {
			this.lastAccessTime = LocalDateTime.now();
		}

		public LocalDateTime getLastAccessTime() {
			return lastAccessTime;
		}

	}

}
