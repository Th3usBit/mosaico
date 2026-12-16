package br.dev.mosaico.market;

import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.HttpClientErrorException;

@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "live", matchIfMissing = true)
class LiveLogoSource implements LogoSource {

	private static final Logger log = LoggerFactory.getLogger(LiveLogoSource.class);
	private final RestClient http = RestClient.create();
	private final String baseUrl;

	LiveLogoSource(@Value("${mosaico.logos.url}") String baseUrl) {
		this.baseUrl = baseUrl;
	}

	/** A origem às vezes responde 503 sob rajada: tenta de novo antes de desistir, para não guardar uma falha passageira como "sem logo". */
	@Override
	public Optional<byte[]> fetch(String ticker) {
		for (int attempt = 1; ; attempt++) {
			try {
				byte[] body = http.get().uri(baseUrl + "/{ticker}.svg", ticker).retrieve().body(byte[].class);
				return Optional.ofNullable(body).filter(b -> b.length > 0);
			} catch (HttpClientErrorException.NotFound e) {
				return Optional.empty();
			} catch (RuntimeException e) {
				if (attempt >= 3) {
					log.warn("Logo fetch failed for {}: {}", ticker, e.toString());
					return Optional.empty();
				}
				try {
					Thread.sleep(400L * attempt);
				} catch (InterruptedException ie) {
					Thread.currentThread().interrupt();
					return Optional.empty();
				}
			}
		}
	}
}
