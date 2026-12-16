package br.dev.mosaico.market;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tira do texto da Wikipédia o que só faz sentido na página dela: o aviso "Este artigo é sobre...", os códigos de bolsa
 * e a pronúncia entre parênteses, e os buracos que a versão em texto puro deixa ("Qualcomm Incorporated () is...").
 * O que é informação ("anteriormente Apple Computer") fica.
 */
final class WikiText {

	/** Primeiro parágrafo que só aponta para outros artigos. */
	private static final Pattern HATNOTE = Pattern.compile(
			"^(?:Este artigo é sobre|This article is about|Este artículo (?:trata|es) sobre|Para [^\\n]*, (?:veja|ver|véase)|For [^\\n]*, see) ?[^\\n]*\\n\\s*");
	private static final Pattern PARENS = Pattern.compile("\\(([^()]*)\\)");
	private static final Pattern BRACKETS = Pattern.compile("\\[[^\\[\\]]*\\]|/[^/\\n]*[\\u0250-\\u02ff][^/\\n]*/");
	private static final String EXCHANGE = "(?:B3|BM&F ?Bovespa|Bovespa|NYSE(?: American| Arca)?|NASDAQ|Nasdaq|LSE|TSX|BMV|BCBA|KRX|TYO|SEHK|SIX|FWB)";
	private static final String TICKER = "[A-Z][A-Z0-9]{3}\\d{1,2}B?";
	/** "B3: PETR4", "NYSE: DIS", "Bovespa MPXE3" ou só "SANB11": com isso, o parêntese é de códigos de bolsa. */
	private static final Pattern LISTING = Pattern.compile(EXCHANGE + "\\s*:.*|" + EXCHANGE + "\\s+" + TICKER + "|" + TICKER);
	/** Soltos, "NYSE", "22470" e "TIMB" podem ser outra coisa; ao lado de um código de bolsa, são mais um pedaço dele. */
	private static final Pattern LISTING_REST = Pattern.compile(EXCHANGE + "|\\d{4,5}|[A-Z]{1,5}(?:\\.[A-Z])?");
	private static final Pattern PRONUNCIATION = Pattern.compile("(?iu).*(?:pronunciation|pronunciación|pronúncia)\\b.*");
	/** "SISS-koh", "mə-DUR-nə": a sílaba forte em maiúsculas. */
	private static final Pattern RESPELLING = Pattern.compile(".*(?:\\b\\p{Lu}{2,}-\\p{Ll}|\\p{Ll}-\\p{Lu}{2,}\\b).*");

	private WikiText() {
	}

	static String clean(String raw) {
		String text = HATNOTE.matcher(raw.strip()).replaceFirst("");
		Matcher m = PARENS.matcher(text);
		StringBuilder out = new StringBuilder();
		while (m.find()) m.appendReplacement(out, Matcher.quoteReplacement(parens(m.group(1))));
		m.appendTail(out);
		return out.toString()
				.replaceAll("[ \\u00a0]{2,}", " ")
				.replaceAll("[ \\u00a0]+([,.;:)])(?=\\s|$)", "$1")
				.replaceAll("(?<!\\.)\\.\\.(?!\\.)", ".")
				.strip();
	}

	/** O parêntese sem as sobras; vazio quando não resta nada. Sem sobra nenhuma, ele volta como veio. */
	private static String parens(String inside) {
		// O que está entre colchetes (ou barras, com símbolos fonéticos) é a pronúncia em símbolos; sai antes, porque pode ter vírgula dentro.
		String plain = BRACKETS.matcher(inside).replaceAll("");
		boolean gap = plain.isBlank() || plain.matches("(?s)^[\\s\\u00a0]*[,;\\s\\u00a0].*"); // a pronúncia sumiu do texto puro
		List<String> parts = new ArrayList<>();
		for (String p : plain.split("[,;\\n]")) if (!p.isBlank()) parts.add(p.strip());
		boolean listing = parts.stream().anyMatch(p -> LISTING.matcher(p).matches());
		List<String> keep = parts.stream()
				.filter(p -> !LISTING.matcher(p).matches() && !(listing && LISTING_REST.matcher(p).matches()))
				.filter(p -> !PRONUNCIATION.matcher(p).matches() && !(gap && RESPELLING.matcher(p).matches()))
				.toList();
		if (keep.isEmpty()) return "";
		return keep.size() == parts.size() && !gap ? "(" + inside + ")" : "(" + String.join(", ", keep) + ")";
	}
}
