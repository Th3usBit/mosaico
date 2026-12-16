package br.dev.mosaico.market;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.HashMap;
import java.util.Map;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Versões curtas das descrições (`traducoes.json`) nos idiomas em que a fonte não tem texto: raiz do código -> idioma -> texto.
 * Foram escritas a partir do próprio texto da fonte, que continua sendo o link. Se o artigo surgir no idioma, ele passa a valer.
 */
final class Translations {

	private static final Map<String, Map<String, String>> BY_ROOT = load();

	private Translations() {
	}

	/** Texto da empresa no idioma, pela raiz do código; nulo se não há. */
	static String of(String root, String lang) {
		return BY_ROOT.getOrDefault(root, Map.of()).get(lang);
	}

	static Map<String, Map<String, String>> all() {
		return BY_ROOT;
	}

	private static Map<String, Map<String, String>> load() {
		try (InputStream in = Translations.class.getResourceAsStream("/traducoes.json")) {
			JsonNode all = JsonMapper.builder().build().readTree(in);
			Map<String, Map<String, String>> out = new HashMap<>();
			for (var company : all.properties()) {
				Map<String, String> texts = new HashMap<>();
				for (var text : company.getValue().properties()) texts.put(text.getKey(), text.getValue().asString(""));
				out.put(company.getKey(), Map.copyOf(texts));
			}
			return Map.copyOf(out);
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}
}
