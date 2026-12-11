package cn.surveyking.server.ai.config;

import io.netty.channel.ChannelOption;
import io.netty.handler.timeout.ReadTimeoutHandler;
import io.netty.handler.timeout.WriteTimeoutHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.netty.http.client.HttpClient;
import reactor.netty.resources.ConnectionProvider;

import java.time.Duration;
import java.util.concurrent.TimeUnit;

@Configuration
public class AiConfiguration {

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

}
