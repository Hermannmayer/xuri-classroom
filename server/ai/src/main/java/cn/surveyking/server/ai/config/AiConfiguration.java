package cn.surveyking.server.ai.config;

import cn.surveyking.server.core.uitls.OutboundUrlGuard;
import io.netty.channel.ChannelOption;
import io.netty.handler.timeout.ReadTimeoutHandler;
import io.netty.handler.timeout.WriteTimeoutHandler;
import io.netty.resolver.AddressResolver;
import io.netty.resolver.AddressResolverGroup;
import io.netty.resolver.InetNameResolver;
import io.netty.resolver.InetSocketAddressResolver;
import io.netty.util.concurrent.EventExecutor;
import io.netty.util.concurrent.Promise;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.netty.http.client.HttpClient;
import reactor.netty.resources.ConnectionProvider;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Configuration
public class AiConfiguration {

	@Value("${sk.ai.allow-private-endpoints:false}")
	private boolean allowPrivateEndpoints;

	@Bean
	public WebClient webClient() {
		ConnectionProvider provider = ConnectionProvider.builder("ai-http-pool")
				.maxConnections(32)
				.pendingAcquireTimeout(Duration.ofSeconds(15))
				.maxIdleTime(Duration.ofSeconds(25))
				.maxLifeTime(Duration.ofMinutes(5))
				.evictInBackground(Duration.ofSeconds(30))
				.build();
		HttpClient httpClient = HttpClient.create(provider)
				.resolver(new SafeAiAddressResolverGroup(allowPrivateEndpoints))
				.followRedirect(false)
				.option(ChannelOption.CONNECT_TIMEOUT_MILLIS, 15_000)
				.responseTimeout(Duration.ofSeconds(120))
				.doOnConnected(conn -> conn
						.addHandlerLast(new ReadTimeoutHandler(120, TimeUnit.SECONDS))
						.addHandlerLast(new WriteTimeoutHandler(30, TimeUnit.SECONDS)));
		return WebClient.builder()
				.clientConnector(new ReactorClientHttpConnector(httpClient))
				.codecs(configurer -> configurer.defaultCodecs().maxInMemorySize(16 * 1024 * 1024))
				.build();
	}

	/**
	 * 在 Netty 建连阶段校验 DNS 解析结果，防止校验与建连之间的 DNS Rebinding（TOCTOU）。
	 */
	private static final class SafeAiAddressResolverGroup extends AddressResolverGroup<InetSocketAddress> {

		private final boolean allowPrivateEndpoints;

		private SafeAiAddressResolverGroup(boolean allowPrivateEndpoints) {
			this.allowPrivateEndpoints = allowPrivateEndpoints;
		}

		@Override
		protected AddressResolver<InetSocketAddress> newResolver(EventExecutor executor) {
			return new InetSocketAddressResolver(executor, new InetNameResolver(executor) {
				@Override
				protected void doResolve(String inetHost, Promise<InetAddress> promise) {
					try {
						InetAddress[] all = InetAddress.getAllByName(inetHost);
						OutboundUrlGuard.assertAiResolvedAddresses(inetHost, all, allowPrivateEndpoints);
						promise.setSuccess(all[0]);
					}
					catch (Exception e) {
						promise.setFailure(e);
					}
				}

				@Override
				protected void doResolveAll(String inetHost, Promise<List<InetAddress>> promise) {
					try {
						InetAddress[] all = InetAddress.getAllByName(inetHost);
						OutboundUrlGuard.assertAiResolvedAddresses(inetHost, all, allowPrivateEndpoints);
						promise.setSuccess(Arrays.asList(all));
					}
					catch (Exception e) {
						promise.setFailure(e);
					}
				}
			});
		}

	}

}
