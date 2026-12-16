package br.dev.mosaico.market;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Logo genérico para testes e para rodar sem internet. Tickers começados por "ZZ" não têm logo. */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "fixture")
class FixtureLogoSource implements LogoSource {

	@Override
	public Optional<byte[]> fetch(String ticker) {
		if (ticker.startsWith("ZZ")) return Optional.empty();
		String svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"56\" height=\"56\"><rect width=\"56\" height=\"56\" fill=\"#335\"/></svg>";
		return Optional.of(svg.getBytes(StandardCharsets.UTF_8));
	}
}
