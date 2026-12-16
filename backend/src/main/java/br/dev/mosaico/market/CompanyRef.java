package br.dev.mosaico.market;

import java.util.Map;

/**
 * Uma empresa na Wikidata: o identificador, o título do artigo da Wikipédia em cada idioma (pt, en, es),
 * o ano de fundação e o site oficial. Ano e site são nulos quando não informados.
 */
public record CompanyRef(String id, Map<String, String> titles, Integer founded, String website) {
}
