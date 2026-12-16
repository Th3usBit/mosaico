package br.dev.mosaico.market;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Nomes oficiais: comparar sem acento e sem forma jurídica, e mostrar sem caixa alta. */
final class Names {

	private static final Pattern MARKS = Pattern.compile("\\p{M}+");
	/** Forma jurídica e ruído de cadastro: não ajudam a achar a empresa. */
	private static final Pattern LEGAL = Pattern.compile(
			"\\b(s\\s?a|s a|sa|ltda|cia|companhia|inc|incorporated|corp|corporation|company|co|ltd|limited|plc|n\\s?v|nv|ag|se|holdings?|"
					+ "participacoes|em recuperacao judicial|responsabilidade limitada|fundo de investimento imobiliario|"
					+ "fundo de indice|classe de indice|de investimento|investimento|fii|etf)\\b");
	private static final Set<String> LOWER = Set.of("de", "da", "do", "das", "dos", "e", "em", "of", "the", "and", "y", "del");
	private static final Set<String> UPPER = Set.of("s.a.", "s.a", "sa", "s/a", "etf", "fii", "bb", "xp", "btg", "csn", "dtvm", "msci",
			"s&p", "cdi", "ipca", "bdr", "n.v.", "us", "usa", "eua", "b3", "brl", "usd", "esg", "ima-b", "ibov", "imob",
			"cri", "cra", "lci", "tvm", "bnp", "hsbc", "ubs", "rbr", "vbi", "jgp", "btgp", "bv", "ii", "iii", "iv", "bm&fbovespa", "sp", "rj", "mg", "rs", "pr");

	private Names() {
	}

	/** "Itaú Unibanco Holding S.A." -> "itau unibanco": minúsculas, sem acento, sem pontuação e sem forma jurídica. */
	static String key(String name) {
		if (name == null) return "";
		String s = MARKS.matcher(Normalizer.normalize(name, Normalizer.Form.NFD)).replaceAll("").toLowerCase(Locale.ROOT);
		s = s.replaceAll("['’`]", ""); // "McDonald's" e "Mcdonalds" são o mesmo nome
		s = s.replaceAll("[^a-z0-9&]+", " ").trim();
		s = LEGAL.matcher(s).replaceAll(" ");
		return s.replaceAll("\\s+", " ").trim().replaceFirst("^the (?=.)", "");
	}

	/**
	 * Os dois nomes são a mesma coisa: iguais (também sem espaços: "Mercado Libre" e "Mercadolibre"),
	 * ou um é o outro seguido de mais palavras ("vibra energia" e "vibra").
	 */
	static boolean same(String a, String b) {
		String x = key(a), y = key(b);
		if (x.length() < 3 || y.length() < 3) return false;
		return x.equals(y) || x.replace(" ", "").equals(y.replace(" ", "")) || x.startsWith(y + " ") || y.startsWith(x + " ");
	}

	/** Mesmo nome, sem aceitar palavras a mais: "Walmart" é "Walmart Inc."; "Walmart Canada" não é. */
	static boolean exact(String a, String b) {
		String x = key(a).replace(" ", ""), y = key(b).replace(" ", "");
		return x.length() >= 2 && x.equals(y); // "BP" e "HP" têm só duas letras
	}

	/** "ISHARES IBOVESPA FUNDO DE ÍNDICE" -> "Ishares Ibovespa Fundo de Índice"; siglas conhecidas ficam em maiúsculas. */
	static String display(String name) {
		if (name == null || name.isBlank()) return name;
		// A B3 troca a vírgula por ponto em nomes estrangeiros: "TESLA. INC" -> "Tesla Inc".
		String[] words = name.trim().replaceAll("\\s+", " ").replaceAll("(?i)\\. (?=(inc|corp|ltd|llc)\\b)", " ").split(" ");
		StringBuilder out = new StringBuilder();
		for (int i = 0; i < words.length; i++) {
			String w = words[i].toLowerCase(Locale.ROOT);
			String shown;
			if (UPPER.contains(w) || w.matches(".*\\d.*")) shown = w.toUpperCase(Locale.ROOT);
			else if (i > 0 && LOWER.contains(w)) shown = w;
			else shown = capitalize(w);
			if (i > 0) out.append(' ');
			out.append(shown);
		}
		return out.toString();
	}

	private static String capitalize(String w) {
		StringBuilder b = new StringBuilder(w);
		// Maiúscula no começo e depois de hífen ou apóstrofo: "d'or" -> "D'Or", "quero-quero" -> "Quero-Quero".
		for (int i = 0; i < b.length(); i++) {
			if (Character.isLetter(b.charAt(i)) && (i == 0 || "-'’".indexOf(b.charAt(i - 1)) >= 0)) b.setCharAt(i, Character.toUpperCase(b.charAt(i)));
		}
		return b.toString();
	}
}
