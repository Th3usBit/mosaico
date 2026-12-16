package br.dev.mosaico.market;

/** Negociação de um ativo em um pregão: quantos negócios e quanto dinheiro (R$). */
public record TradingDay(long trades, double volume) {

	public TradingDay plus(TradingDay other) {
		return new TradingDay(trades + other.trades, volume + other.volume);
	}
}
