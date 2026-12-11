package cn.surveyking.server.core.uitls;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.MalformedURLException;
import java.net.URI;
import java.net.URL;
import java.net.UnknownHostException;
import java.util.Set;
import java.util.function.Consumer;

/**
 * 服务端主动外联前的 URL 安全校验：只放行 http/https，并拒绝解析到回环、内网、链路本地等地址的目标，防止 SSRF。
 */
public final class OutboundUrlGuard {

	private OutboundUrlGuard() {
	}

	/**
	 * 校验并返回可安全访问的 URL
	 * @param raw 待访问的地址
	 * @return 通过校验的 URL
	 * @throws IllegalArgumentException 协议不是 http/https、主机无法解析或解析到内网地址时
	 */
	public static URL requirePublicHttpUrl(String raw) {
		URI uri;
		try {
			uri = URI.create(raw == null ? "" : raw.trim());
		}
		catch (IllegalArgumentException e) {
			throw new IllegalArgumentException("地址格式不正确");
		}
		String scheme = uri.getScheme();
		if (scheme == null || !("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))) {
			throw new IllegalArgumentException("只允许 http/https 地址");
		}
		String host = uri.getHost();
		if (host == null || host.isBlank()) {
			throw new IllegalArgumentException("地址缺少主机名");
		}
		try {
			for (InetAddress address : InetAddress.getAllByName(host)) {
				if (isInternal(address)) {
					throw new IllegalArgumentException("不允许访问内网或本机地址");
				}
			}
			return uri.toURL();
		}
		catch (UnknownHostException | MalformedURLException e) {
			throw new IllegalArgumentException("无法解析主机名");
		}
	}
	private static boolean isInternal(InetAddress address) {
		if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
				|| address.isSiteLocalAddress() || address.isMulticastAddress()) {
			return true;
		}
		byte[] raw = address.getAddress();
		if (raw.length == 4) {
			int first = raw[0] & 0xff;
			int second = raw[1] & 0xff;
			return first == 0 || (first == 100 && second >= 64 && second <= 127);
		}
		return raw.length == 16 && (raw[0] & 0xfe) == 0xfc;
	}

	private static final Set<Integer> REDIRECT_STATUSES = Set.of(301, 302, 303, 307, 308);

	/**
	 * 打开带 SSRF 校验与手动重定向控制的安全 HTTP 连接，防止 30x 跳转到内网或非 HTTP 协议。
	 */
	public static HttpURLConnection openSafeConnection(String rawUrl, int maxRedirects) throws IOException {
		return openSafeConnection(rawUrl, maxRedirects, null);
	}

	/**
	 * 打开带 SSRF 校验与手动重定向控制的安全 HTTP 连接，防止 30x 跳转到内网或非 HTTP 协议。
	 */
	public static HttpURLConnection openSafeConnection(String rawUrl, int maxRedirects,
			Consumer<HttpURLConnection> customizer) throws IOException {
		String currentUrl = rawUrl;
		for (int i = 0; i <= maxRedirects; i++) {
			URL url = requirePublicHttpUrl(currentUrl);
			HttpURLConnection conn = (HttpURLConnection) url.openConnection();
			conn.setInstanceFollowRedirects(false);
			conn.setConnectTimeout(15_000);
			conn.setReadTimeout(30_000);
			if (customizer != null) {
				customizer.accept(conn);
			}
			int status = conn.getResponseCode();
			if (!REDIRECT_STATUSES.contains(status)) {
				return conn;
			}
			String location = conn.getHeaderField("Location");
			conn.disconnect();
			if (location == null || location.isBlank()) {
				throw new IllegalArgumentException("重定向响应缺少 Location 头");
			}
			try {
				currentUrl = url.toURI().resolve(location.trim()).toString();
			}
			catch (java.net.URISyntaxException e) {
				throw new IllegalArgumentException("重定向 Location 格式非法: " + location, e);
			}
		}
		throw new IOException("重定向次数超过上限: " + maxRedirects);
	}

}
