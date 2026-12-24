package cn.surveyking.server.ai.core;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证 AiGateway.stripJsonFence 对推理块、代码围栏、嵌套 JSON 与非法输出的解析不变量。 */
class AiGatewayTest {

	@Test
	void stripsThinkBlockAndMarkdownFenceAndSurroundingText() {
		String raw = "<think>先推导一下 {fake: 1}</think>\n好的，结果如下：\n```json\n{\"score\": 9, \"detail\": {\"ok\": true}}\n```\n以上。";
		assertEquals("{\"score\": 9, \"detail\": {\"ok\": true}}", AiGateway.stripJsonFence(raw));
	}

	@Test
	void handlesStrayClosingThinkTagAndJsonArraysAndEscapedBraces() {
		String raw = "thinking... </think> 前言 [{\"title\": \"花括号 } 不闭合\"}, {\"id\": 2}] 后记";
		assertEquals("[{\"title\": \"花括号 } 不闭合\"}, {\"id\": 2}]", AiGateway.stripJsonFence(raw));
	}

	@Test
	void rejectsEmptyNonJsonAndTruncatedJson() {
		assertThrows(IllegalStateException.class, () -> AiGateway.stripJsonFence(""));
		assertThrows(IllegalStateException.class, () -> AiGateway.stripJsonFence("   "));
		IllegalStateException nonJson = assertThrows(IllegalStateException.class,
				() -> AiGateway.stripJsonFence("抱歉，我无法完成这个请求。"));
		assertTrue(nonJson.getMessage().contains("JSON"));
		assertThrows(IllegalStateException.class, () -> AiGateway.stripJsonFence("{\"incomplete\": [1, 2"));
	}

}
