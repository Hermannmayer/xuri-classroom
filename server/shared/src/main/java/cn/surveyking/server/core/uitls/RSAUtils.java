package cn.surveyking.server.core.uitls;

import lombok.SneakyThrows;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import java.util.Base64;

import jakarta.annotation.PostConstruct;
import javax.crypto.Cipher;
import java.security.*;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.HashMap;




@Component
public class RSAUtils {


	public static String DEFAULT_PUBLIC_KEY;

	public static String DEFAULT_PRIVATE_KEY;

	static {
		try {
			HashMap<String, String> initialKeyPair = genKeyPair();
			DEFAULT_PUBLIC_KEY = initialKeyPair.get("publicKey");
			DEFAULT_PRIVATE_KEY = initialKeyPair.get("privateKey");
		}
		catch (NoSuchAlgorithmException e) {
			throw new ExceptionInInitializerError(e);
		}
	}

	@Value("${sk.security.rsa.public-key:}")
	private String configuredPublicKey;

	@Value("${sk.security.rsa.private-key:}")
	private String configuredPrivateKey;

	@PostConstruct
	@SneakyThrows
	public void init() {
		if (StringUtils.hasText(configuredPublicKey) && StringUtils.hasText(configuredPrivateKey)) {
			String pub = configuredPublicKey.trim();
			String pri = configuredPrivateKey.trim();
			KeyFactory keyFactory = KeyFactory.getInstance("RSA");
			keyFactory.generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(pub)));
			keyFactory.generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(pri)));
			DEFAULT_PUBLIC_KEY = pub;
			DEFAULT_PRIVATE_KEY = pri;
			return;
		}
		HashMap<String, String> keyPair = genKeyPair();
		DEFAULT_PUBLIC_KEY = keyPair.get("publicKey");
		DEFAULT_PRIVATE_KEY = keyPair.get("privateKey");
	}

	/** 生成随机 RSA 密钥对；返回 包含公钥和私钥的 HashMap */
	public static HashMap<String, String> genKeyPair() throws NoSuchAlgorithmException {
		HashMap<String, String> keyMap = new HashMap<>();
		KeyPairGenerator keyPairGen = KeyPairGenerator.getInstance("RSA");
		keyPairGen.initialize(2048, new SecureRandom());
		KeyPair keyPair = keyPairGen.generateKeyPair();
		RSAPublicKey publicKey = (RSAPublicKey) keyPair.getPublic();
		RSAPrivateKey privateKey = (RSAPrivateKey) keyPair.getPrivate();
		String publicKeyStr = Base64.getEncoder().encodeToString(publicKey.getEncoded());
		String privateKeyStr = Base64.getEncoder().encodeToString(privateKey.getEncoded());
		keyMap.put("publicKey", publicKeyStr);
		keyMap.put("privateKey", privateKeyStr);
		return keyMap;
	}

	/** 使用 RSA 公钥加密字符串；返回 加密后的字符串，以 Base64 编码 */
	public static String encrypt(String str, String publicKey) throws Exception {
		byte[] decoded = Base64.getDecoder().decode(publicKey);
		KeyFactory keyFactory = KeyFactory.getInstance("RSA");
		RSAPublicKey RSAKey = (RSAPublicKey) keyFactory.generatePublic(new X509EncodedKeySpec(decoded));
		Cipher cipher = Cipher.getInstance("RSA");
		cipher.init(Cipher.ENCRYPT_MODE, RSAKey);
		return Base64.getEncoder().encodeToString(cipher.doFinal(str.getBytes("UTF-8")));
	}

	/** 使用 RSA 私钥解密字符串；返回 解密后的明文字符串 */
	public static String decrypt(String str, String privateKey) throws Exception {
		byte[] inputByte = Base64.getDecoder().decode(str);
		byte[] decoded = Base64.getDecoder().decode(privateKey);
		PKCS8EncodedKeySpec pkcs8KeySpec = new PKCS8EncodedKeySpec(decoded);
		KeyFactory keyFactory = KeyFactory.getInstance("RSA");
		RSAPrivateKey RSAKey = (RSAPrivateKey) keyFactory.generatePrivate(pkcs8KeySpec);
		Cipher cipher = Cipher.getInstance("RSA");
		cipher.init(Cipher.DECRYPT_MODE, RSAKey);
		return new String(cipher.doFinal(inputByte));
	}

	/** 使用 RSA 私钥解密字符串；返回 解密后的明文字符串 */
	public static String decrypt(String str) throws Exception {
		return decrypt(str, DEFAULT_PRIVATE_KEY);
	}

}