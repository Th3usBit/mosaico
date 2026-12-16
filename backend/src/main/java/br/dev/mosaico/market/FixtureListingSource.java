package br.dev.mosaico.market;

import java.util.Map;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Cadastros da B3 fixos para testes e para rodar sem internet. */
@Component
@ConditionalOnProperty(name = "mosaico.source", havingValue = "fixture")
class FixtureListingSource implements ListingSource {

	@Override
	public Map<String, Listed> listed() {
		return Map.of(
				"PETR", new Listed("PETR", "9512", "PETROLEO BRASILEIRO S.A. PETROBRAS", "PETROBRAS", "33000167000101", false, false),
				"ABEV", new Listed("ABEV", "23264", "AMBEV S.A.", "AMBEV S/A", "07526557000100", false, false),
				"NVDC", new Listed("NVDC", "52019", "NVIDIA CORP", "NVIDIA CORP", null, true, false));
	}

	@Override
	public Optional<CompanyDetail> detail(String codeCvm) {
		return switch (codeCvm) {
			case "9512" -> Optional.of(new CompanyDetail("Pesquisa, lavra, refinação e comércio de petróleo.",
					"Petróleo, Gás e Biocombustíveis / Petróleo, Gás e Biocombustíveis / Exploração, Refino e Distribuição", "NÍVEL 2", "https://petrobras.com.br"));
			case "23264" -> Optional.of(new CompanyDetail("Fabricação e comércio de cervejas, refrigerantes e outras bebidas.",
					"Consumo não Cíclico / Bebidas / Cervejas e Refrigerantes", "TRADICIONAL", "https://ri.ambev.com.br"));
			default -> Optional.empty();
		};
	}

	@Override
	public Map<String, String> funds(String type) {
		return switch (type) {
			case "ETF" -> Map.of("BOVA", "ISHARES IBOVESPA FUNDO DE ÍNDICE");
			case "ETF-CRIPTO" -> Map.of("HASH", "HASHDEX NASDAQ CRYPTO INDEX FUNDO DE ÍNDICE");
			// HGLG: na lista da B3, mas sem informe da CVM nos dados de teste (cai no nome da B3).
			case "FII" -> Map.of("MXRF", "MAXI RENDA FUNDO DE INVESTIMENTO IMOBILIÁRIO", "HGLG", "PÁTRIA LOG FUNDO DE INVESTIMENTO IMOBILIÁRIO");
			default -> Map.of();
		};
	}
}
