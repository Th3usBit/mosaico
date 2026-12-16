package br.dev.mosaico.market;

import java.util.Collection;
import java.util.Map;
import java.util.Optional;

/** Wikidata e Wikipédia. Trocável por configuração (mosaico.source). */
public interface ProfileSource {

	/** Código do ativo na B3 -> empresa, pelos códigos que a Wikidata registra. */
	Map<String, CompanyRef> companies();

	/**
	 * Resumos dos artigos `titles` na Wikipédia do idioma `lang`, por título pedido.
	 * Artigo que não existe fica de fora. Se a origem falhar no meio, devolve o que conseguiu.
	 */
	Map<String, CompanySummary> summaries(String lang, Collection<String> titles);

	/**
	 * Empresa pelo nome oficial, só quando o nome do item bate com o pedido e o item é de fato uma empresa
	 * (com sede no Brasil, se `brazil`). Vazio quando não acha; lança exceção quando a origem falha.
	 */
	Optional<CompanyRef> findByName(String name, String lang, boolean brazil);
}
