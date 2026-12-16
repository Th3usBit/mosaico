package br.dev.mosaico.market;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Arruma os textos da ficha da B3 para a tela: pontos no lugar de vírgulas, tudo em maiúsculas, abreviações, erros de
 * digitação e frases cortadas em 200 letras. Só a escrita muda; o que a empresa declarou continua igual.
 */
final class B3Text {

	/** Tamanho em que a B3 corta a atividade. */
	private static final int CUT_AT = 200;

	/** Escrita da B3 -> escrita certa (expressões regulares, na ordem). */
	private static final Map<String, String> FIXES = new LinkedHashMap<>();
	static {
		FIXES.put("à (ó|o)rgãos", "a órgãos");
		FIXES.put("púbic(o|a)", "públic$1");
		FIXES.put("\\badminstra", "administra");
		FIXES.put("\\bsitemas\\b", "sistemas");
		FIXES.put("\\b([Vv])esturio\\b", "$1estuário");
		FIXES.put("\\b([Ii])moveis\\b", "$1móveis");
		FIXES.put("\\b([Cc])omercio\\b", "$1omércio");
		FIXES.put("\\b([Ii])ndustria (e|metal)", "$1ndústria $2");
		FIXES.put("\\bagropecuario\\b", "agropecuário");
		FIXES.put("\\bmedico hospitalar\\b", "médico-hospitalar");
		FIXES.put("^Fabricação aparelhos", "Fabricação de aparelhos");
		FIXES.put("distribuiçãoe ", "distribuição e ");
		FIXES.put("\\b[Pp]/ ?(?=\\p{L})", "para ");
		FIXES.put("\\b[Ff]ab\\. de\\b", "fabricação de");
		FIXES.put("\\bPartic\\. em\\b", "Participação em");
		FIXES.put("\\bPart\\. Capital outras empresas qualquer", "Participação no capital de outras empresas, de qualquer");
		FIXES.put("\\bLogística\\.transporte\\b", "Logística, transporte");
		FIXES.put("\\x96", " – ");
		// Cortados pela B3 no meio da última palavra.
		FIXES.put("\\balimentíci$", "alimentício");
		FIXES.put("\\bmineração[.,] tele$", "mineração, telecomunicações");
		FIXES.put("\\bimobiliár$", "imobiliários");
	}

	private static final Map<String, String> SECTORS = Map.of(
			"Serv.Méd.Hospit..Análises e Diagnósticos", "Serviços Médicos, Hospitalares, Análises e Diagnósticos",
			"Máq. e Equip. Industriais", "Máquinas e Equipamentos Industriais",
			"Máq. e Equip. Construção e Agrícolas", "Máquinas e Equipamentos de Construção e Agrícolas",
			"Motores . Compressores e Outros", "Motores, Compressores e Outros",
			"Açucar e Alcool", "Açúcar e Álcool",
			"Hoteis e Restaurantes", "Hotéis e Restaurantes");

	private B3Text() {
	}

	/** Ponto seguido de palavra minúscula volta a ser vírgula, e o texto termina com ponto (ou reticências, se foi cortado). */
	static String activity(String raw) {
		String t = raw.strip().replaceAll("\\s+", " ");
		boolean cut = raw.strip().length() >= CUT_AT && !t.matches(".*[.)]$");
		if (t.length() > 3 && t.equals(t.toUpperCase(Locale.ROOT))) t = t.toLowerCase(Locale.ROOT);
		if (!t.isEmpty()) t = Character.toUpperCase(t.charAt(0)) + t.substring(1);
		String before = t;
		for (var fix : FIXES.entrySet()) t = t.replaceAll(fix.getKey(), fix.getValue());
		// A última palavra foi completada: a frase não termina mais cortada.
		if (cut && !before.substring(before.length() - 4).equals(t.substring(t.length() - 4))) cut = false;
		t = t.replaceAll("\\.\\s+(?=\\p{javaLowerCase})", ", ").replaceAll("\\s*;\\s*", "; ").replaceAll("\\s+", " ").strip();
		if (t.endsWith(".")) return t;
		return t + (cut ? "…" : ".");
	}

	/** "Saúde / X / X" -> "Saúde / X", com vírgulas e sem abreviações. */
	static String industry(String raw) {
		Set<String> levels = new LinkedHashSet<>();
		for (String level : raw.split("\\s+/\\s+")) {
			String l = level.strip();
			levels.add(SECTORS.getOrDefault(l, l.replaceAll("\\s*\\.\\s+", ", ")));
		}
		return String.join(" / ", levels);
	}

	/** "BOVESPA NIVEL 1" -> "NÍVEL 1", como a própria B3 chama o segmento. */
	static String listing(String raw) {
		return raw.replaceAll("^BOVESPA NIVEL (\\d)$", "NÍVEL $1").replaceAll("^CIA MENOR PORTE$", "COMPANHIA DE MENOR PORTE");
	}
}
