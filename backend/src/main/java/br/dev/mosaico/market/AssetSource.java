package br.dev.mosaico.market;

import java.util.List;

/** De onde vêm os ativos. Trocável por configuração (mosaico.source). */
public interface AssetSource {
	List<RawStock> fetchAll();
}
