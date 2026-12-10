// 基于服务端 JWT 密钥派生子密钥，为客户端 Cookie 提供 HMAC-SHA256 签名与常量时间验签。
package cn.surveyking.server.core.security;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Optional;

@Component
@RequiredArgsConstructor
public class CookieSigner {

	private static final String HMAC_ALG = "HmacSHA256";

	private static final String DOMAIN_LABEL = "sk-cookie-signer-v1";

	private final JwtTokenUtil jwtTokenUtil;

	private SecretKey derivedKey;

	@PostConstruct
	void init() {
		byte[] masterBytes = jwtTokenUtil.getSigningKey().getEncoded();
		byte[] derivedBytes = computeHmac(new SecretKeySpec(masterBytes, HMAC_ALG),
				DOMAIN_LABEL.getBytes(StandardCharsets.UTF_8));
		this.derivedKey = new SecretKeySpec(derivedBytes, HMAC_ALG);
	}

	/** 对指定用途与作用域的载荷生成签名值（payload.base64urlMac）。 */
	public String sign(String purpose, String scopeId, String payload) {
		if (purpose == null || scopeId == null || payload == null) {
			throw new IllegalArgumentException("purpose, scopeId and payload must not be null");
		}
		byte[] mac = computeHmac(derivedKey, canonicalInput(purpose, scopeId, payload));
		return payload + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(mac);
	}

	/** 校验签名并返回原始载荷；格式非法或验签失败返回空。 */
	public Optional<String> verify(String purpose, String scopeId, String signedValue) {
		if (purpose == null || scopeId == null || signedValue == null || signedValue.isEmpty()) {
			return Optional.empty();
		}
		int dotIndex = signedValue.lastIndexOf('.');
		if (dotIndex <= 0 || dotIndex >= signedValue.length() - 1) {
			return Optional.empty();
		}
		String payload = signedValue.substring(0, dotIndex);
		String signaturePart = signedValue.substring(dotIndex + 1);
		byte[] actualMac;
		try {
			actualMac = Base64.getUrlDecoder().decode(signaturePart);
		}
		catch (IllegalArgumentException ex) {
			return Optional.empty();
		}
		byte[] expectedMac = computeHmac(derivedKey, canonicalInput(purpose, scopeId, payload));
		if (!MessageDigest.isEqual(expectedMac, actualMac)) {
			return Optional.empty();
		}
		return Optional.of(payload);
	}

	private static byte[] canonicalInput(String purpose, String scopeId, String payload) {
		return (purpose + "|" + scopeId + "|" + payload).getBytes(StandardCharsets.UTF_8);
	}

	private static byte[] computeHmac(SecretKey key, byte[] input) {
		try {
			Mac mac = Mac.getInstance(HMAC_ALG);
			mac.init(key);
			return mac.doFinal(input);
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("Failed to compute HMAC-SHA256", ex);
		}
	}

}
