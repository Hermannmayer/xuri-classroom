// 验证 IPUtils 对可信代理与伪造 X-Forwarded-For 头的客户端真实 IP 解析。
package cn.surveyking.server.core.uitls;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;

class IPUtilsTest {

	@Test
	void directUntrustedClientIgnoresSpoofedForwardedFor() {
		MockHttpServletRequest request = new MockHttpServletRequest();
		request.setRemoteAddr("8.8.8.8");
		request.addHeader("X-Forwarded-For", "1.1.1.1");

		assertEquals("8.8.8.8", IPUtils.getClientIpAddress(request));
	}

	@Test
	void trustedProxyResolvesRightmostUntrustedClientFromForwardedFor() {
		MockHttpServletRequest request = new MockHttpServletRequest();
		request.setRemoteAddr("172.17.0.2");
		request.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.5, 172.16.0.3");

		assertEquals("203.0.113.9", IPUtils.getClientIpAddress(request));
	}

	@Test
	void allPrivateChainFallsBackToLeftmostValidInternalIp() {
		MockHttpServletRequest request = new MockHttpServletRequest();
		request.setRemoteAddr("172.17.0.2");
		request.addHeader("X-Forwarded-For", "10.0.0.2, 192.168.1.5, 172.16.0.3");

		assertEquals("10.0.0.2", IPUtils.getClientIpAddress(request));
	}

}
