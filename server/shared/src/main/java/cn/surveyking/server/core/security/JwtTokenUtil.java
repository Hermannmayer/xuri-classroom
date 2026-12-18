package cn.surveyking.server.core.security;

import cn.surveyking.server.domain.dto.SurveyWechatIdentity;
import cn.surveyking.server.domain.dto.UserTokenView;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.MalformedJwtException;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.UnsupportedJwtException;
import io.jsonwebtoken.io.Encoders;
import io.jsonwebtoken.lang.Maps;
import io.jsonwebtoken.security.Keys;
import io.jsonwebtoken.security.SignatureException;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.util.Collections;
import java.util.Date;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
@RequiredArgsConstructor
public class JwtTokenUtil {

	private static final int MIN_SECRET_BYTES = 32;

	private final ObjectMapper objectMapper;

	@Value("${sk.security.jwt.secret:}")
	private String configuredJwtSecret;

	private String jwtSecret;

	private SecretKey signingKey;

	private JwtParser userParser;

	private JwtParser wechatParser;

	private JwtParser genericParser;

	@Value("${sk.security.jwt.expiration-seconds:28800}")
	private long jwtExpirationSeconds;

	@PostConstruct
	void initJwtSecret() {
		if (configuredJwtSecret != null && !configuredJwtSecret.trim().isEmpty()) {
			jwtSecret = configuredJwtSecret.trim();
		}
		else {
			jwtSecret = generateSecurityKey();
			log.warn("未配置 sk.security.jwt.secret（环境变量 SK_JWT_SECRET），已随机生成 JWT 密钥：重启后所有登录态将失效，多实例之间无法互认。");
		}
		byte[] keyBytes = jwtSecret.getBytes(StandardCharsets.UTF_8);
		if (keyBytes.length < MIN_SECRET_BYTES) {
			throw new IllegalStateException("sk.security.jwt.secret 长度不足 32 字节（256 bit），请重新生成高强度密钥");
		}
		this.signingKey = Keys.hmacShaKeyFor(keyBytes);
		this.userParser = Jwts.parser()
			.deserializeJsonWith(
					new JwtJsonCodec.Jackson3Deserializer(objectMapper, Maps.of("user", UserTokenView.class).build()))
			.verifyWith(signingKey)
			.build();
		this.wechatParser = Jwts.parser()
			.deserializeJsonWith(new JwtJsonCodec.Jackson3Deserializer(objectMapper,
					Maps.of("surveyWechat", SurveyWechatIdentity.class).build()))
			.verifyWith(signingKey)
			.build();
		this.genericParser = Jwts.parser()
			.deserializeJsonWith(new JwtJsonCodec.Jackson3Deserializer(objectMapper, Collections.emptyMap()))
			.verifyWith(signingKey)
			.build();
	}


	private final Map<String, Long> revokedTokens = new ConcurrentHashMap<>();

	private final Map<String, Long> userRevokedBefore = new ConcurrentHashMap<>();

	/** 主动吊销单个 JWT（用于退出登录） */
	public void revokeToken(String token) {
		if (token == null || token.isBlank()) {
			return;
		}
		long expireAt = System.currentTimeMillis() + jwtExpirationSeconds * 1000;
		try {
			Date exp = genericParser.parseSignedClaims(token).getPayload().getExpiration();
			if (exp != null) {
				expireAt = exp.getTime();
			}
		}
		catch (Exception ignored) {
		}
		pruneExpiredRevocations();
		revokedTokens.put(sha256Hex(token), expireAt);
	}

	/** 吊销某用户在当前时刻之前签发的全部 JWT（用于改密、重置密码、禁用账号） */
	public void revokeUserTokens(String userId) {
		if (userId == null || userId.isBlank()) {
			return;
		}
		pruneExpiredRevocations();
		userRevokedBefore.put(userId, (System.currentTimeMillis() / 1000L) * 1000L);
	}

	/** 判断 JWT 是否已被主动吊销 */
	public boolean isRevoked(String token, String userId) {
		if (token == null || token.isBlank()) {
			return true;
		}
		Long exp = revokedTokens.get(sha256Hex(token));
		if (exp != null && exp > System.currentTimeMillis()) {
			return true;
		}
		if (userId != null) {
			Long cutoff = userRevokedBefore.get(userId);
			if (cutoff != null) {
				try {
					Date iat = genericParser.parseSignedClaims(token).getPayload().getIssuedAt();
					if (iat != null && iat.getTime() < cutoff) {
						return true;
					}
				}
				catch (Exception ignored) {
					return true;
				}
			}
		}
		return false;
	}

	private void pruneExpiredRevocations() {
		if (revokedTokens.size() > 1024) {
			long now = System.currentTimeMillis();
			revokedTokens.entrySet().removeIf(e -> e.getValue() <= now);
		}
	}

	private static String sha256Hex(String value) {
		try {
			MessageDigest md = MessageDigest.getInstance("SHA-256");
			return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
		}
		catch (Exception e) {
			return Integer.toHexString(value.hashCode());
		}
	}

	/** 返回预计算的服务端 HMAC 签名密钥，供内部派生子密钥使用。 */
	public SecretKey getSigningKey() {
		return signingKey;
	}

	public String generateAccessToken(UserTokenView user) {
		return Jwts.builder()
			.serializeToJsonWith(new JwtJsonCodec.Jackson3Serializer(objectMapper))
			.claim("user", user)
			.setIssuedAt(new Date())
			.setExpiration(new Date(System.currentTimeMillis() + jwtExpirationSeconds * 1000))
			.signWith(signingKey)
			.compact();
	}

	public String generateSurveyWechatToken(SurveyWechatIdentity identity) {
		return Jwts.builder()
			.serializeToJsonWith(new JwtJsonCodec.Jackson3Serializer(objectMapper))
			.claim("surveyWechat", identity)
			.setIssuedAt(new Date())
			.setExpiration(new Date(System.currentTimeMillis() + jwtExpirationSeconds * 1000))
			.signWith(signingKey)
			.compact();
	}

	/** 单次验签并解析登录用户载荷，无效或过期 Token 返回空。 */
	public Optional<UserTokenView> parseUser(String token) {
		if (token == null || token.isBlank()) {
			return Optional.empty();
		}
		try {
			return Optional
				.ofNullable(userParser.parseSignedClaims(token).getPayload().get("user", UserTokenView.class));
		}
		catch (JwtException | IllegalArgumentException ex) {
			log.debug("Invalid JWT token - {}", ex.getMessage());
			return Optional.empty();
		}
	}

	public boolean validate(String token) {
		try {
			genericParser.parseSignedClaims(token);
			return true;
		}
		catch (SignatureException ex) {
			log.error("Invalid JWT signature - {}", ex.getMessage());
		}
		catch (MalformedJwtException ex) {
			log.error("Invalid JWT token - {}", ex.getMessage());
		}
		catch (ExpiredJwtException ex) {
			log.debug("Expired JWT token - {}", ex.getMessage());
		}
		catch (UnsupportedJwtException ex) {
			log.error("Unsupported JWT token - {}", ex.getMessage());
		}
		catch (IllegalArgumentException ex) {
			log.error("JWT claims string is empty - {}", ex.getMessage());
		}
		return false;
	}

	public UserTokenView getUser(String token) {
		return userParser.parseSignedClaims(token).getPayload().get("user", UserTokenView.class);
	}

	public SurveyWechatIdentity getSurveyWechatIdentity(String token) {
		return wechatParser.parseSignedClaims(token).getPayload().get("surveyWechat", SurveyWechatIdentity.class);
	}

	private static String generateSecurityKey() {
		Key key = Keys.secretKeyFor(SignatureAlgorithm.HS512);
		return Encoders.BASE64.encode(key.getEncoded());
	}

}
