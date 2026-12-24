package cn.surveyking.server.core.uitls;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.URL;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** 验证 OutboundUrlGuard 的协议限制、私网/环回/链路本地拦截及 AI 白名单 CIDR 放行不变量（离线零 DNS）。 */
class OutboundUrlGuardTest {

	private static final String AI_ALLOWLIST_PROP = "xuri.ai.allowed-private-hosts";

	@AfterEach
	void clearProp() {
		System.clearProperty(AI_ALLOWLIST_PROP);
	}

	@Test
	void rejectsNonHttpSchemesAndMalformedUrls() {
		assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl(null));
		assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl(""));
		assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl("file:///etc/passwd"));
		assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl("ftp://example.com/a"));
		assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl("javascript:alert(1)"));
		assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl("http://"));
		assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl("not a url"));
	}

	@Test
	void rejectsInternalIpv4AndIpv6Literals() {
		String[] blocked = {
			"http://127.0.0.1:8080/a",
			"http://10.0.0.1/a",
			"http://172.16.0.1/a",
			"http://192.168.1.10/a",
			"http://169.254.169.254/latest/meta-data/",
			"http://100.64.0.1/a",
			"http://0.0.0.0/a",
			"http://[::1]/a",
			"http://[fe80::1]/a",
			"http://[fc00::1]/a",
			"http://[fd12:3456::1]/a",
		};
		for (String url : blocked) {
			assertThrows(IllegalArgumentException.class, () -> OutboundUrlGuard.requirePublicHttpUrl(url),
					"应拦截内网地址: " + url);
		}
	}

	@Test
	void allowsPublicIpLiteral() {
		URL url = OutboundUrlGuard.requirePublicHttpUrl("https://93.184.216.34/path");
		assertEquals("https", url.getProtocol());
		assertEquals("93.184.216.34", url.getHost());
	}

	@Test
	void assertAiResolvedAddressesEnforcesRebindingProtectionAndAllowlist() throws Exception {
		InetAddress loopback = InetAddress.getByAddress(new byte[] { 127, 0, 0, 1 });
		InetAddress privateNet = InetAddress.getByAddress(new byte[] { 10, 20, 30, 40 });
		InetAddress publicIp = InetAddress.getByAddress(new byte[] { 93, (byte) 184, (byte) 216, 34 });

		assertThrows(IllegalArgumentException.class,
				() -> OutboundUrlGuard.assertAiResolvedAddresses("llm.example.com", new InetAddress[] {}, false));
		assertThrows(IllegalArgumentException.class,
				() -> OutboundUrlGuard.assertAiResolvedAddresses("llm.example.com",
						new InetAddress[] { publicIp, loopback }, false));
		assertDoesNotThrow(() -> OutboundUrlGuard.assertAiResolvedAddresses("llm.example.com",
				new InetAddress[] { publicIp }, false));
		assertDoesNotThrow(() -> OutboundUrlGuard.assertAiResolvedAddresses("ollama.local",
				new InetAddress[] { loopback }, true));

		System.setProperty(AI_ALLOWLIST_PROP, "10.20.0.0/16,ollama.internal");
		assertDoesNotThrow(() -> OutboundUrlGuard.assertAiResolvedAddresses("vllm.local",
				new InetAddress[] { privateNet }, false));
		assertDoesNotThrow(() -> OutboundUrlGuard.assertAiResolvedAddresses("ollama.internal",
				new InetAddress[] { loopback }, false));
		assertThrows(IllegalArgumentException.class,
				() -> OutboundUrlGuard.assertAiResolvedAddresses("other.local", new InetAddress[] { loopback }, false));
		assertThrows(IllegalArgumentException.class,
				() -> OutboundUrlGuard.requirePublicHttpUrl("http://10.20.30.40/v1"),
				"AI 白名单不得放宽 requirePublicHttpUrl");
	}

}
