package br.dev.mosaico.market;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.HashMap;
import java.util.Map;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Descrições escritas por nós (`sobre.json`), a partir do site oficial da empresa, para quem não tem artigo na Wikipédia
 * nem atividade na B3. Só entram quando as outras fontes não têm nada, e o link é o do site de onde vieram.
 */
final class OwnTexts {

	private static final Map<String, Map<String, CompanySummary>> BY_ROOT = load();

	private OwnTexts() {
	}

	/** Texto da empresa no idioma, pela raiz do código; nulo se não escrevemos nenhum. */
	static CompanySummary of(String root, String lang) {
		return BY_ROOT.getOrDefault(root, Map.of()).get(lang);
	}

	static Map<String, Map<String, CompanySummary>> all() {
		return BY_ROOT;
	}

	private static Map<String, Map<String, CompanySummary>> load() {
		try (InputStream in = OwnTexts.class.getResourceAsStream("/sobre.json")) {
			JsonNode all = JsonMapper.builder().build().readTree(in);
			Map<String, Map<String, CompanySummary>> out = new HashMap<>();
			for (var e : all.properties()) {
				Map<String, CompanySummary> texts = new HashMap<>();
				for (String lang : ProfileService.LANGS) {
					texts.put(lang, new CompanySummary(e.getValue().path(lang).asString(""), e.getValue().path("url").asString("")));
				}
				out.put(e.getKey(), Map.copyOf(texts));
			}
			return Map.copyOf(out);
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}
}
