package br.dev.mosaico.market;

import java.util.Map;
import java.util.Optional;

/** Cadastros públicos da B3. Trocável por configuração (mosaico.source). */
public interface ListingSource {

	/** Raiz do código -> emissor (empresas brasileiras e BDRs). */
	Map<String, Listed> listed();

	/** Ficha da empresa. Vazio quando não há; lança exceção quando a origem falha. */
	Optional<CompanyDetail> detail(String codeCvm);

	/** Raiz do código -> nome oficial do fundo, para o tipo "FII" ou "ETF". */
	Map<String, String> funds(String type);
}
