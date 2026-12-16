package br.dev.mosaico.market;

import com.fasterxml.jackson.annotation.JsonInclude;

/** Um ativo negociado na B3, já normalizado para o que a interface precisa. */
public record Asset(
		String ticker,
		String name,
		double price,
		double change,      // variação do dia, em %
		long volume,        // títulos negociados
		double turnover,    // volume financeiro do dia, em R$
		Double marketCap,   // valor de mercado, em R$; nulo quando não informado
		String category,
		String sector,
		boolean hasLogo,    // false quando só existe o ícone genérico da origem
		boolean liquid,     // está entre os ativos de maior negociação do seu tipo
		int rank,           // posição entre os líquidos do tipo (1 = mais negociado); 0 quando não é líquido
		@JsonInclude(JsonInclude.Include.NON_NULL)
		String aka) {       // como as pessoas chamam o ativo ("Banco do Brasil", "Google"): só serve à busca

	public Asset withLogo(boolean hasLogo) {
		return new Asset(ticker, name, price, change, volume, turnover, marketCap, category, sector, hasLogo, liquid, rank, aka);
	}

	public Asset withLiquidity(boolean liquid, int rank) {
		return new Asset(ticker, name, price, change, volume, turnover, marketCap, category, sector, hasLogo, liquid, rank, aka);
	}

	public Asset withNames(String name, String aka) {
		return new Asset(ticker, name, price, change, volume, turnover, marketCap, category, sector, hasLogo, liquid, rank, aka);
	}
}
