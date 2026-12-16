package br.dev.mosaico.market;

/** Item como chega da origem dos dados. Só os campos que usamos. */
public record RawStock(
		String stock,
		String name,
		Double close,
		Double change,
		Double volume,
		Double market_cap,
		String sector,
		String type,
		String subType,
		String logo) {
}
