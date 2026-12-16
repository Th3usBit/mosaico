package br.dev.mosaico.market;

import java.util.Map;

/** Dados abertos da CVM sobre fundos. Trocável por configuração (mosaico.source). */
public interface FundSource {

	/** Raiz do código -> dados do FII (informe mensal). */
	Map<String, FundFacts> fiis();

	/** Nome normalizado (Names.key) -> dados do ETF (cadastro de classes de índice). */
	Map<String, FundFacts> etfs();
}
