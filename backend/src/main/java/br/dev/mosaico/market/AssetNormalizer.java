package br.dev.mosaico.market;

import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/** Converte o item bruto no modelo da interface. Nunca produz NaN nem infinito. */
public final class AssetNormalizer {

	static final String OTHER = "other";
	static final String NO_SECTOR = "none";

	/** Códigos neutros: quem traduz para o idioma da pessoa é a interface. */
	private static final Map<String, String> CATEGORIES = Map.of(
			"stock", "stock", "unit", "unit", "fii", "fii", "etf", "etf",
			"bdr", "bdr", "fi-agro", "fiagro", "fi-infra", "fi-infra");

	/** Tipos que o produto não mostra: units, Fiagro, Fi-Infra e outros fundos ficam de fora. */
	private static final Set<String> HIDDEN = Set.of("unit", "fiagro", "fi-infra", OTHER);

	/**
	 * Mercado fracionário (PETR4F): é a mesma ação, vendida em menos de 100 unidades. Contar os dois códigos
	 * dobraria as altas, as quedas e os totais.
	 */
	private static final Pattern FRACTIONAL = Pattern.compile("^[A-Z0-9]{4}\\d{1,2}B?F$");

	/** Só as quatro letras (BOVA): é o valor de referência de um ETF, calculado pela B3. Ninguém compra nem vende por esse código. */
	private static final Pattern REFERENCE = Pattern.compile("^[A-Z]{4}$");

	private AssetNormalizer() {
	}

	public static Optional<Asset> normalize(RawStock raw) {
		if (raw == null || raw.stock() == null || raw.stock().isBlank()) return Optional.empty();
		if (!finite(raw.close()) || !finite(raw.change())) return Optional.empty();
		String category = categoryOf(raw);
		if (HIDDEN.contains(category)) return Optional.empty();
		String ticker = raw.stock().trim().toUpperCase();
		if (FRACTIONAL.matcher(ticker).matches() || REFERENCE.matcher(ticker).matches()) return Optional.empty();
		long volume = finite(raw.volume()) ? Math.max(0, Math.round(raw.volume())) : 0L;
		String name = raw.name() == null ? ticker : raw.name().replace("\uFFFD", "").trim();
		if (name.isEmpty()) name = ticker;
		Double cap = finite(raw.market_cap()) ? raw.market_cap() : null;
		return Optional.of(new Asset(
				ticker, name, round(raw.close(), 4), round(raw.change(), 2), volume,
				round(raw.close() * volume, 2), cap, category,
				sectorCode(raw.sector()), hasRealLogo(raw.logo()), false, 0, null));
	}

	/** A origem devolve um ícone genérico (BRAPI.svg) quando não tem o logo do ativo; esse não vale. */
	static boolean hasRealLogo(String logo) {
		return logo == null || logo.isBlank() || !logo.endsWith("/BRAPI.svg");
	}

	static String sectorCode(String sector) {
		if (sector == null || sector.isBlank()) return NO_SECTOR;
		return sector.trim().toLowerCase().replaceAll("[^a-z0-9]+", "-");
	}

	static String categoryOf(RawStock raw) {
		String sub = raw.subType();
		if (sub != null && CATEGORIES.containsKey(sub)) return CATEGORIES.get(sub);
		if ("bdr".equals(raw.type())) return CATEGORIES.get("bdr");
		if ("stock".equals(raw.type())) return CATEGORIES.get("stock");
		return OTHER;
	}

	private static boolean finite(Double v) {
		return v != null && !v.isNaN() && !v.isInfinite();
	}

	private static double round(double v, int places) {
		double f = Math.pow(10, places);
		return Math.round(v * f) / f;
	}
}
