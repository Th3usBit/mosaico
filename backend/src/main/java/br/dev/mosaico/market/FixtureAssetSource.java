package br.dev.mosaico.market;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Dados fixos para testes e para rodar sem internet. */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "fixture")
class FixtureAssetSource implements AssetSource {

	@Override
	public List<RawStock> fetchAll() {
		try (InputStream in = new ClassPathResource("fixture/list.json").getInputStream()) {
			return JsonMapper.builder().build().readValue(in, RawPage.class).stocks();
		} catch (IOException e) {
			throw new IllegalStateException("unreadable fixture", e);
		}
	}
}
