// 验证 JwtTokenUtil 的密钥强度校验及 Token 生成与验签解析行为。
package cn.surveyking.server.core.security;

import cn.surveyking.server.domain.dto.UserTokenView;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtTokenUtilTest {

	private static final String VALID_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

	@Test
	void shortSecretThrowsIllegalStateOnInit() {
		JwtTokenUtil util = new JwtTokenUtil(new ObjectMapper());
		ReflectionTestUtils.setField(util, "configuredJwtSecret", "too-short-secret");

		assertThrows(IllegalStateException.class, util::initJwtSecret);
	}

	@Test
	void validTokenParsesUserAndInvalidOrExpiredReturnsEmpty() {
		JwtTokenUtil util = new JwtTokenUtil(new ObjectMapper());
		ReflectionTestUtils.setField(util, "configuredJwtSecret", VALID_SECRET);
		ReflectionTestUtils.setField(util, "jwtExpirationSeconds", 3600L);
		util.initJwtSecret();

		String token = util.generateAccessToken(new UserTokenView("user-42"));
		Optional<UserTokenView> parsed = util.parseUser(token);
		assertTrue(parsed.isPresent());
		assertEquals("user-42", parsed.get().getUserId());

		String tampered = token.substring(0, token.length() - 1) + (token.endsWith("A") ? "B" : "A");
		assertTrue(util.parseUser(tampered).isEmpty());

		JwtTokenUtil expiredUtil = new JwtTokenUtil(new ObjectMapper());
		ReflectionTestUtils.setField(expiredUtil, "configuredJwtSecret", VALID_SECRET);
		ReflectionTestUtils.setField(expiredUtil, "jwtExpirationSeconds", -10L);
		expiredUtil.initJwtSecret();
		String expiredToken = expiredUtil.generateAccessToken(new UserTokenView("user-42"));
		assertTrue(util.parseUser(expiredToken).isEmpty());
	}

}
