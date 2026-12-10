// 验证 CookieSigner 的 HMAC 签名、防篡改与跨用途/跨作用域隔离。
package cn.surveyking.server.core.security;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CookieSignerTest {

	private static final String TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

	private CookieSigner cookieSigner;

	@BeforeEach
	void setUp() {
		JwtTokenUtil jwtTokenUtil = new JwtTokenUtil(new ObjectMapper());
		ReflectionTestUtils.setField(jwtTokenUtil, "configuredJwtSecret", TEST_SECRET);
		jwtTokenUtil.initJwtSecret();
		cookieSigner = new CookieSigner(jwtTokenUtil);
		cookieSigner.init();
	}

	@Test
	void signAndVerifyRestoresOriginalPayload() {
		String signed = cookieSigner.sign("random", "proj1", "ans1");
		assertEquals(Optional.of("ans1"), cookieSigner.verify("random", "proj1", signed));
	}

	@Test
	void tamperedPayloadOrMacFailsVerification() {
		String signed = cookieSigner.sign("random", "proj1", "ans1");
		int dot = signed.lastIndexOf('.');
		String tamperedPayload = "ans2" + signed.substring(dot);
		char lastChar = signed.charAt(signed.length() - 1);
		char flipped = lastChar == 'A' ? 'B' : 'A';
		String tamperedMac = signed.substring(0, signed.length() - 1) + flipped;

		assertTrue(cookieSigner.verify("random", "proj1", tamperedPayload).isEmpty());
		assertTrue(cookieSigner.verify("random", "proj1", tamperedMac).isEmpty());
	}

	@Test
	void crossPurposeOrCrossScopeFailsVerification() {
		String signed = cookieSigner.sign("result", "proj1", "ans1");

		assertTrue(cookieSigner.verify("random", "proj1", signed).isEmpty());
		assertTrue(cookieSigner.verify("result", "proj2", signed).isEmpty());
	}

}
