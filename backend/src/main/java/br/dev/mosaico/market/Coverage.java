package br.dev.mosaico.market;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** Conta, a cada carga completa, quais empresas têm descrição e lista as que ficaram só com a frase geral. */
final class Coverage {

	private static final Map<String, String> KINDS = Map.of("company", "Ações", "bdr", "BDRs de empresas");

	private final Map<String, Integer> total = new TreeMap<>();
	private final Map<String, List<String>> without = new TreeMap<>();
	private final Map<String, List<String>> otherLanguage = new TreeMap<>();

	/** Fundos ficam de fora: o texto deles é montado com os dados da CVM e da B3. */
	void add(Asset a, String kind, boolean hasText) {
		if (!KINDS.containsKey(kind)) return;
		total.merge(kind, 1, Integer::sum);
		if (!hasText) without.computeIfAbsent(kind, k -> new ArrayList<>()).add(a.ticker());
	}

	/** Tem descrição, mas não no idioma: entrou empresa nova e falta a versão dela em `traducoes.json`. */
	void addLanguage(Asset a, String kind, String lang, String textLang) {
		if (!KINDS.containsKey(kind) || lang.equals(textLang)) return;
		otherLanguage.computeIfAbsent(lang, k -> new ArrayList<>()).add(a.ticker());
	}

	int missing() {
		return without.values().stream().mapToInt(List::size).sum();
	}

	String headline() {
		List<String> parts = new ArrayList<>();
		total.forEach((kind, n) -> parts.add(KINDS.get(kind) + ": " + (n - without.getOrDefault(kind, List.of()).size()) + " de " + n + " com descrição"));
		return String.join("; ", parts);
	}

	/** A primeira linha é o resumo; depois, a lista de quem falta. */
	String markdown() {
		StringBuilder b = new StringBuilder(headline()).append('\n');
		without.forEach((kind, tickers) -> b.append("\n**").append(KINDS.get(kind)).append(" sem descrição (").append(tickers.size())
				.append("):** ").append(String.join(", ", tickers)).append('\n'));
		otherLanguage.forEach((lang, tickers) -> b.append("\n**Sem versão em ").append(lang).append(" (").append(tickers.size())
				.append("):** ").append(String.join(", ", tickers)).append('\n'));
		return b.toString();
	}
}
