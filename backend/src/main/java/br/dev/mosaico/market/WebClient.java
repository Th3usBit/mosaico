package br.dev.mosaico.market;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Acesso HTTP às fontes públicas (Wikimedia, B3, CVM), com a identificação do projeto no User-Agent
 * e uma nova tentativa quando a origem pede para esperar (HTTP 429).
 * `fetch` separa "não existe" (vazio) de "falhou" (exceção), para falha passageira nunca virar ausência guardada.
 */
@Component
class WebClient {

	private static final Logger log = LoggerFactory.getLogger(WebClient.class);
	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
			.followRedirects(HttpClient.Redirect.NORMAL).build();
	private final JsonMapper json = JsonMapper.builder().build();
	private final String userAgent;

	WebClient(@Value("${mosaico.profile.user-agent}") String userAgent) {
		this.userAgent = userAgent;
	}

	/** Corpo da resposta; vazio para 404. Lança UncheckedIOException em qualquer outra falha. */
	Optional<byte[]> fetch(String url, String accept, Duration timeout) {
		for (int attempt = 1; ; attempt++) {
			try {
				HttpRequest req = HttpRequest.newBuilder(URI.create(url)).timeout(timeout)
						.header("User-Agent", userAgent).header("Accept", accept).GET().build();
				HttpResponse<byte[]> res = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
				if (res.statusCode() == 404) return Optional.empty();
				if (res.statusCode() == 429 && attempt == 1) {
					long wait = res.headers().firstValue("Retry-After").map(WebClient::seconds).orElse(5L);
					pause(Duration.ofSeconds(Math.min(wait, 60)));
					continue;
				}
				if (res.statusCode() != 200) throw new IOException("HTTP " + res.statusCode());
				return Optional.of(res.body());
			} catch (IOException e) {
				throw new java.io.UncheckedIOException(short_(url) + ": " + e.getMessage(), e);
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw new IllegalStateException("interrupted", e);
			}
		}
	}

	Optional<JsonNode> json(String url, String accept, Duration timeout) {
		return fetch(url, accept, timeout).map(json::readTree);
	}

	JsonNode parse(String text) {
		return json.readTree(text);
	}

	/** Como `json`, mas registra a falha e devolve vazio: para cargas em lote, que seguem com o que der. */
	Optional<JsonNode> jsonOrEmpty(String url, String accept, Duration timeout) {
		try {
			return json(url, accept, timeout);
		} catch (RuntimeException e) {
			log.warn("Request failed: {}", e.getMessage());
			return Optional.empty();
		}
	}

	/** Pausa entre pedidos de um lote, como as fontes públicas pedem. */
	static void pause(Duration d) {
		try {
			Thread.sleep(d.toMillis());
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("interrupted", e);
		}
	}

	private static long seconds(String header) {
		try {
			return Math.max(1, Long.parseLong(header.trim()));
		} catch (NumberFormatException e) {
			return 5;
		}
	}

	private static String short_(String url) {
		return url.length() > 100 ? url.substring(0, 100) + "…" : url;
	}
}
