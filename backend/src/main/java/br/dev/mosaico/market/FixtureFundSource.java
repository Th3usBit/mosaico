package br.dev.mosaico.market;

import java.util.Map;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Dados da CVM fixos para testes e para rodar sem internet. */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "fixture")
class FixtureFundSource implements FundSource {

	@Override
	public Map<String, FundFacts> fiis() {
		return Map.of("MXRF", new FundFacts("Maxi Renda Fundo de Investimento Imobiliário", "Multicategoria", null, "Ativa",
				"BTG Pactual Serviços Financeiros S.A. DTVM", null, 2012, 3_870_000_000.0, 1_250_000L));
	}

	@Override
	public Map<String, FundFacts> etfs() {
		return Map.of(Names.key("ISHARES IBOVESPA CLASSE DE ÍNDICE - RESPONSABILIDADE LIMITADA"),
				new FundFacts("Ishares Ibovespa Classe de Índice", null, null, null, "BNP Paribas Asset Management Brasil Ltda.",
						"Blackrock Brasil Gestora de Investimentos Ltda.", null, 16_537_016_586.85, null));
	}
}
